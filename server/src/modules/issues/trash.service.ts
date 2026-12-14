import {
  TRASH_DAYS,
  canBeParent,
  canDeleteIssue,
  canRestoreIssue,
  formatIssueKey,
  type Issue,
  type MemberRecord,
  type RestoredIssue,
  type RestoredMany,
  type TrashItem,
  type TrashRecord,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import type { ReadStore, Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';
import { AppError, conflict, forbidden, notFound } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { requireOpenProject } from '../projects/projects.service';
import { findIssue, toIssueRef } from './issues.queries';
import { changeSprint } from './issues.service';

const DAY_MS = 86_400_000;
const expiryOf = (entry: TrashRecord) => Date.parse(entry.deletedAt) + TRASH_DAYS * DAY_MS;
const mainIssue = (entry: TrashRecord) => entry.issues.find((i) => i.id === entry.issueId)!;

/**
 * Moves an issue with its subtasks, comments, time and attachments out of the workspace into one trash
 * record. Nothing else has to know about deleted issues, because they are no longer among the others.
 */
export function moveToTrash(tx: Transaction, actor: MemberRecord, issue: Issue): TrashRecord {
  requireOpenProject(tx, issue.projectId);
  if (!canDeleteIssue(actor, issue)) throw forbidden('Only the owner or the reporter can delete this issue');
  const all = tx.all('issues');
  const issues = [issue, ...all.filter((i) => i.parentId === issue.id && i.type === 'SUBTASK')];
  const ids = new Set(issues.map((i) => i.id));
  const entry: TrashRecord = {
    id: newId('trs'),
    issueId: issue.id,
    deletedAt: tx.now,
    deletedBy: actor.id,
    issues,
    comments: tx.all('comments').filter((c) => ids.has(c.issueId)),
    worklogs: tx.all('worklogs').filter((w) => ids.has(w.issueId)),
    attachments: tx.all('attachments').filter((a) => a.issueId !== null && ids.has(a.issueId)),
    inboundLinks: [],
    detached: [],
  };

  for (const { id, sprintId } of issues) {
    if (tx.get('sprints', sprintId)?.status === 'ACTIVE') changeSprint(tx, id, sprintId, null);
    tx.delete('issues', id);
  }
  for (const other of all) {
    if (ids.has(other.id)) continue;
    const lost = other.links.filter((l) => ids.has(l.issueId));
    const detached = other.parentId !== null && ids.has(other.parentId);
    if (!lost.length && !detached) continue;
    for (const link of lost) entry.inboundLinks.push({ from: other.id, link });
    if (detached) entry.detached.push({ issueId: other.id, parentId: other.parentId! });
    tx.put('issues', {
      ...other,
      links: other.links.filter((l) => !ids.has(l.issueId)),
      parentId: detached ? null : other.parentId,
      version: other.version + 1,
    });
  }
  for (const c of entry.comments) tx.delete('comments', c.id);
  for (const w of entry.worklogs) tx.delete('worklogs', w.id);
  // The files stay in storage until the trash entry goes.
  for (const a of entry.attachments) tx.delete('attachments', a.id);
  tx.put('trash', entry);
  recordActivity(tx, {
    actorId: actor.id,
    type: 'ISSUE_DELETED',
    summary: `deleted ${issue.key} "${issue.title}"`,
    issue,
  });
  return entry;
}

export const toTrashItem = (entry: TrashRecord): TrashItem => {
  const issue = mainIssue(entry);
  return {
    id: entry.id,
    issue: toIssueRef(issue),
    projectId: issue.projectId,
    reporterId: issue.reporterId,
    deletedAt: entry.deletedAt,
    deletedBy: entry.deletedBy,
    expiresAt: new Date(expiryOf(entry)).toISOString(),
    subtasks: entry.issues.length - 1,
    comments: entry.comments.length,
    attachments: entry.attachments.length,
  };
};

export const trashIssue = (ctx: AppContext, actor: MemberRecord, idOrKey: string): Promise<TrashItem> =>
  ctx.storage.transact('delete issue', (tx) => toTrashItem(moveToTrash(tx, actor, findIssue(tx, idOrKey))));

/** Newest first. */
export const listTrash = (ctx: AppContext): TrashItem[] =>
  ctx.storage
    .all('trash')
    .filter((entry) => expiryOf(entry) > ctx.clock().getTime())
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt))
    .map(toTrashItem);

function findEntry(store: ReadStore, id: string): TrashRecord {
  const entry = store.get('trash', id);
  if (!entry) throw notFound('Deleted issue');
  return entry;
}

/**
 * Brings everything back. The workspace may have changed since the deletion, so every reference is checked
 * again, and what no longer fits is left out and reported instead of failing the whole restore.
 */
export const restoreFromTrash = (ctx: AppContext, actor: MemberRecord, id: string): Promise<RestoredIssue> =>
  ctx.storage.transact('restore issue', (tx) => restoreEntry(tx, actor, id));

function restoreEntry(tx: Transaction, actor: MemberRecord, id: string): RestoredIssue {
  const entry = findEntry(tx, id);
  const original = mainIssue(entry);
  if (!canRestoreIssue(actor, original))
    throw forbidden('Only the owner or the reporter can restore this issue');
  requireOpenProject(tx, original.projectId);
  if (tx.get('issues', original.id)) throw conflict(`${original.key} exists already`, 'ALREADY_RESTORED');
  const notes = new Set<string>();
  const ids = new Set(entry.issues.map((i) => i.id));
  const exists = (issueId: string) => ids.has(issueId) || tx.get('issues', issueId) !== undefined;

  const restore = (issue: Issue): Issue => {
    const next = { ...issue, updatedAt: tx.now, version: issue.version + 1 };
    // After an old backup was restored, the number may belong to a newer issue.
    if (tx.all('issues').some((i) => i.key === issue.key)) {
      const project = tx.get('projects', issue.projectId)!;
      next.number = project.issueCounter + 1;
      next.key = formatIssueKey(project.key, next.number);
      tx.put('projects', { ...project, issueCounter: next.number });
      notes.add(`${issue.key} is in use by another issue, so this one is now ${next.key}`);
    }
    if (next.parentId && !ids.has(next.parentId)) {
      const parent = tx.get('issues', next.parentId);
      if (!parent || !canBeParent(parent.type, next.type)) {
        const trashed = tx.all('trash').find((t) => t.issues.some((i) => i.id === next.parentId));
        if (trashed && next.type === 'SUBTASK')
          throw conflict(`Restore ${mainIssue(trashed).key} first, which it belongs to`, 'PARENT_IN_TRASH');
        next.parentId = null;
        if (next.type === 'SUBTASK') next.type = 'TASK';
        notes.add(
          issue.type === 'SUBTASK'
            ? 'Its parent issue no longer exists, so it is now a task'
            : 'It no longer belongs to an epic, because that is gone',
        );
      }
    }
    const sprint = tx.get('sprints', next.sprintId);
    // Finished work stays with its sprint. Open work of a completed sprint goes back to the backlog.
    if (next.sprintId && (!sprint || (sprint.status === 'COMPLETED' && next.status !== 'DONE'))) {
      next.sprintId = null;
      notes.add(`${sprint?.name ?? 'Its sprint'} is over, so it is in the backlog now`);
    } else if (sprint?.status === 'ACTIVE') changeSprint(tx, next.id, null, sprint.id);
    if (next.assigneeId && tx.get('members', next.assigneeId)?.status !== 'ACTIVE') {
      next.assigneeId = null;
      notes.add('The person it was assigned to is no longer active');
    }
    next.links = next.links.filter((l) => exists(l.issueId));
    if (next.links.length < issue.links.length) notes.add('Some linked issues no longer exist');
    return tx.put('issues', next);
  };
  // The issue itself first, so that its subtasks find their parent.
  const restored = restore(original);
  for (const issue of entry.issues) if (issue.id !== original.id) restore(issue);

  for (const { from, link } of entry.inboundLinks) {
    const other = tx.get('issues', from);
    if (!other || other.links.some((l) => l.id === link.id)) continue;
    tx.put('issues', { ...other, links: [...other.links, link], version: other.version + 1 });
  }
  for (const { issueId, parentId } of entry.detached) {
    const child = tx.get('issues', issueId);
    const parent = tx.get('issues', parentId);
    // Someone may have given it another parent since.
    if (child && parent && child.parentId === null && canBeParent(parent.type, child.type))
      tx.put('issues', { ...child, parentId, version: child.version + 1 });
  }
  for (const c of entry.comments) tx.put('comments', c);
  for (const w of entry.worklogs) tx.put('worklogs', w);
  for (const a of entry.attachments) tx.put('attachments', a);
  tx.delete('trash', entry.id);
  recordActivity(tx, {
    actorId: actor.id,
    type: 'ISSUE_RESTORED',
    summary: `restored ${restored.key} from the trash`,
    issue: restored,
  });
  return { issue: toIssueRef(restored), notes: [...notes] };
}

/** Brings several deleted issues back in the given order. Those that cannot come back stay in the trash. */
export function restoreMany(ctx: AppContext, actor: MemberRecord, ids: string[]): Promise<RestoredMany> {
  return ctx.storage.transact('restore issues', (tx) => {
    const result: RestoredMany = { restored: [], skipped: [] };
    for (const id of new Set(ids)) {
      const entry = tx.get('trash', id);
      try {
        result.restored.push(tx.part((part) => restoreEntry(part, actor, id)));
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        const issue = entry && mainIssue(entry);
        result.skipped.push({ issueId: issue?.id ?? id, key: issue?.key ?? null, reason: error.message });
      }
    }
    return result;
  });
}

/** Removes one deleted issue and its files for good. */
export async function purgeFromTrash(ctx: AppContext, actor: MemberRecord, id: string): Promise<void> {
  const files = await ctx.storage.transact('purge issue', (tx) => {
    const entry = findEntry(tx, id);
    const issue = mainIssue(entry);
    tx.delete('trash', id);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'ISSUE_PURGED',
      summary: `removed ${issue.key} "${issue.title}" from the trash for good`,
      issue,
    });
    return entry.attachments.map((a) => a.fileId);
  });
  for (const fileId of files) await ctx.storage.removeFile(fileId);
}

/** Removes everything that has been in the trash for too long. */
export async function purgeExpiredTrash(ctx: AppContext): Promise<number> {
  const now = ctx.clock().getTime();
  const isExpired = (entry: TrashRecord) => expiryOf(entry) <= now;
  if (!ctx.storage.all('trash').some(isExpired)) return 0;
  const expired = await ctx.storage.transact('purge trash', (tx) => {
    const entries = tx.all('trash').filter(isExpired);
    for (const entry of entries) tx.delete('trash', entry.id);
    return entries;
  });
  for (const a of expired.flatMap((entry) => entry.attachments)) await ctx.storage.removeFile(a.fileId);
  return expired.length;
}
