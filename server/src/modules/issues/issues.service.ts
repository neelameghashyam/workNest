import {
  canBeParent,
  canDeleteIssue,
  canTransition,
  extractMentions,
  formatDuration,
  formatIssueKey,
  type FieldChange,
  type Issue,
  type IssueStatus,
  type LinkType,
  type MemberRecord,
  type Project,
  type RichTextDoc,
  type createIssueSchema,
  type updateIssueSchema,
} from '@worknest/shared';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import type { ReadStore, Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';
import { badRequest, conflict, forbidden, notFound, versionConflict } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { issueLink, notify } from '../notifications/notifications.service';
import { requireActiveMember, requireOpenProject } from '../projects/projects.service';
import { getConfig, rememberLabels } from '../settings/settings.service';
import { findIssue } from './issues.queries';

const RANK_STEP = 1024;
const MIN_RANK_GAP = 1e-6;

type Editable = Omit<z.output<typeof updateIssueSchema>, 'version'>;

// ── Rules ──────────────────────────────────────────────────────────────────

function checkPlacement(store: ReadStore, project: Project, issue: Issue): void {
  if (issue.type === 'SUBTASK' && !issue.parentId)
    throw badRequest('A subtask needs a parent issue', 'PARENT_REQUIRED');
  if (issue.parentId) {
    const parent = store.get('issues', issue.parentId);
    if (!parent || parent.projectId !== project.id || parent.id === issue.id)
      throw badRequest('The parent must be another issue in the same project', 'INVALID_PARENT');
    if (!canBeParent(parent.type, issue.type))
      throw badRequest('That issue type cannot be placed under this parent', 'INVALID_PARENT');
  }
  if (issue.sprintId) {
    if (issue.type === 'EPIC' || issue.type === 'SUBTASK')
      throw badRequest('Epics and subtasks are not planned into sprints themselves', 'NOT_PLANNABLE');
    const sprint = store.get('sprints', issue.sprintId);
    if (sprint?.projectId !== project.id) throw badRequest('That sprint belongs to another project');
  }
}

function checkComponents(project: Project, components: readonly string[], known: readonly string[] = []) {
  const unknown = components.filter((c) => !project.components.includes(c) && !known.includes(c));
  if (unknown.length) throw badRequest(`Unknown component: ${unknown.join(', ')}`, 'UNKNOWN_COMPONENT');
}

/** Keeps the sprint's scope history, which the burndown is calculated from. */
export function changeSprint(tx: Transaction, issueId: string, from: string | null, to: string | null): void {
  if (from === to) return;
  for (const [sprintId, change] of [
    [from, 'REMOVED'],
    [to, 'ADDED'],
  ] as const) {
    const sprint = tx.get('sprints', sprintId);
    if (!sprint) continue;
    // Leaving a completed sprint is fine: its results were frozen when it ended.
    if (sprint.status === 'COMPLETED' && change === 'ADDED')
      throw conflict(`${sprint.name} is completed and can no longer change`, 'SPRINT_COMPLETED');
    if (sprint.status === 'ACTIVE')
      tx.put('sprints', { ...sprint, scopeLog: [...sprint.scopeLog, { at: tx.now, issueId, change }] });
  }
}

const withStatus = (issue: Issue, status: IssueStatus, now: string): Issue => ({
  ...issue,
  status,
  completedAt: status === 'DONE' ? (issue.completedAt ?? now) : null,
});

// ── Notifications ──────────────────────────────────────────────────────────

function notifyAssigned(tx: Transaction, actor: MemberRecord, issue: Issue) {
  notify(tx, [issue.assigneeId], {
    type: 'ISSUE_ASSIGNED',
    title: `${actor.name} assigned ${issue.key} to you`,
    detail: issue.title,
    link: issueLink(issue),
    issueId: issue.id,
    actorId: actor.id,
  });
}

export function notifyMentions(
  tx: Transaction,
  actor: MemberRecord,
  issue: Issue,
  docs: (RichTextDoc | null | undefined)[],
  previous: (RichTextDoc | null | undefined)[] = [],
): string[] {
  const before = new Set(previous.flatMap(extractMentions));
  const mentioned = [...new Set(docs.flatMap(extractMentions))].filter((id) => !before.has(id));
  notify(tx, mentioned, {
    type: 'MENTION',
    title: `${actor.name} mentioned you in ${issue.key}`,
    detail: issue.title,
    link: issueLink(issue),
    issueId: issue.id,
    actorId: actor.id,
  });
  return mentioned;
}

// ── Commands ───────────────────────────────────────────────────────────────

export function createIssue(
  ctx: AppContext,
  actor: MemberRecord,
  input: z.output<typeof createIssueSchema>,
): Promise<Issue> {
  return ctx.storage.transact('create issue', (tx) => {
    const project = requireOpenProject(tx, input.projectId);
    const config = getConfig(tx);
    if (!config.enabledTypes.includes(input.type))
      throw badRequest(`${config.typeLabels[input.type]} is turned off in settings`, 'TYPE_DISABLED');
    if (input.assigneeId) requireActiveMember(tx, input.assigneeId);
    checkComponents(project, input.components ?? []);

    const number = project.issueCounter + 1;
    const ranks = tx.all('issues').map((i) => (i.projectId === project.id ? i.rank : 0));
    const status = input.status ?? (input.sprintId ? 'TO_DO' : 'BACKLOG');
    const issue: Issue = withStatus(
      {
        id: newId('iss'),
        key: formatIssueKey(project.key, number),
        number,
        projectId: project.id,
        type: input.type,
        title: input.title,
        description: input.description ?? null,
        acceptanceCriteria: input.acceptanceCriteria ?? null,
        status,
        priority: input.priority ?? 'NONE',
        assigneeId: input.assigneeId ?? null,
        reporterId: actor.id,
        labels: input.labels ?? [],
        components: input.components ?? [],
        startDate: input.startDate ?? null,
        dueDate: input.dueDate ?? null,
        estimateMinutes: input.estimateMinutes ?? null,
        storyPoints: input.storyPoints ?? null,
        parentId: input.parentId ?? null,
        sprintId: input.sprintId ?? null,
        links: [],
        rank: ranks.reduce((max, r) => Math.max(max, r), 0) + RANK_STEP,
        completedAt: null,
        createdAt: tx.now,
        updatedAt: tx.now,
        version: 1,
      },
      status,
      tx.now,
    );
    checkPlacement(tx, project, issue);
    // The counter belongs to numbering, not to the project's editable fields, so `version` stays as it is.
    tx.put('projects', { ...project, issueCounter: number });
    tx.put('issues', issue);
    changeSprint(tx, issue.id, null, issue.sprintId);
    rememberLabels(tx, issue.labels);

    for (const id of input.attachmentIds ?? []) {
      const attachment = tx.get('attachments', id);
      if (!attachment || attachment.issueId || attachment.uploadedBy !== actor.id)
        throw badRequest('An attachment is missing or already used', 'INVALID_ATTACHMENT');
      tx.put('attachments', { ...attachment, issueId: issue.id, projectId: project.id });
    }

    recordActivity(tx, { actorId: actor.id, type: 'ISSUE_CREATED', summary: `created ${issue.key}`, issue });
    notifyAssigned(tx, actor, issue);
    notifyMentions(tx, actor, issue, [issue.description, issue.acceptanceCriteria]);
    return issue;
  });
}

/** Applies a change inside an existing operation: validation, history, sprint scope and notifications. */
export function applyIssueChange(
  tx: Transaction,
  actor: MemberRecord,
  current: Issue,
  patch: Editable,
): Issue {
  const project = requireOpenProject(tx, current.projectId);
  const config = getConfig(tx);
  const memberName = (id: string | null) => (id ? (tx.get('members', id)?.name ?? null) : null);
  const changes: FieldChange[] = [];
  let next: Issue = { ...current };

  const set = <K extends keyof Editable & keyof Issue>(
    field: K,
    show: (value: Issue[K]) => string | null,
  ) => {
    const value = patch[field] as Issue[K] | undefined;
    if (value === undefined || JSON.stringify(value) === JSON.stringify(current[field])) return false;
    next[field] = value;
    changes.push({ field, from: show(current[field]), to: show(value) });
    return true;
  };

  if (patch.status && !canTransition(config, current.status, patch.status))
    throw badRequest(
      `The workflow does not allow moving from ${config.statusLabels[current.status]} to ${config.statusLabels[patch.status]}`,
      'TRANSITION_NOT_ALLOWED',
    );

  set('title', (v) => v);
  const typeChanged = set('type', (v) => config.typeLabels[v]);
  const statusChanged = set('status', (v) => config.statusLabels[v]);
  set('priority', (v) => config.priorityLabels[v]);
  const assigneeChanged = set('assigneeId', memberName);
  set('labels', (v) => v.join(', ') || null);
  set('components', (v) => v.join(', ') || null);
  set('startDate', (v) => v);
  set('dueDate', (v) => v);
  set('estimateMinutes', (v) => (v === null ? null : formatDuration(v)));
  set('storyPoints', (v) => (v === null ? null : String(v)));
  const parentChanged = set('parentId', (v) => tx.get('issues', v)?.key ?? null);
  const sprintChanged = set('sprintId', (v) => tx.get('sprints', v)?.name ?? null);
  // Long texts are recorded as changed without copying both versions into the history.
  set('description', () => null);
  set('acceptanceCriteria', () => null);
  if (!changes.length) return current;

  if (typeChanged && !config.enabledTypes.includes(next.type))
    throw badRequest(`${config.typeLabels[next.type]} is turned off in settings`, 'TYPE_DISABLED');
  if (typeChanged)
    for (const child of tx.all('issues'))
      if (child.parentId === current.id && !canBeParent(next.type, child.type))
        throw conflict('Move the child issues elsewhere before changing the type', 'HAS_CHILDREN');
  if (assigneeChanged && next.assigneeId) requireActiveMember(tx, next.assigneeId);
  if (patch.components) checkComponents(project, next.components, current.components);
  if (typeChanged || parentChanged || sprintChanged) checkPlacement(tx, project, next);

  next = withStatus(next, next.status, tx.now);
  next.version = current.version + 1;
  next.updatedAt = tx.now;
  tx.put('issues', next);
  changeSprint(tx, next.id, current.sprintId, next.sprintId);
  if (patch.labels) rememberLabels(tx, next.labels);

  const only = changes.length === 1;
  recordActivity(tx, {
    actorId: actor.id,
    type:
      only && statusChanged
        ? 'ISSUE_STATUS_CHANGED'
        : only && assigneeChanged
          ? 'ISSUE_ASSIGNED'
          : 'ISSUE_UPDATED',
    summary:
      only && statusChanged
        ? `moved ${next.key} to ${config.statusLabels[next.status]}`
        : only && assigneeChanged
          ? next.assigneeId
            ? `assigned ${next.key} to ${memberName(next.assigneeId)}`
            : `unassigned ${next.key}`
          : `updated ${next.key}`,
    issue: next,
    changes,
  });

  if (assigneeChanged) notifyAssigned(tx, actor, next);
  if (statusChanged)
    notify(tx, [next.reporterId, assigneeChanged ? null : next.assigneeId], {
      type: 'STATUS_CHANGED',
      title: `${next.key} moved to ${config.statusLabels[next.status]}`,
      detail: next.title,
      link: issueLink(next),
      issueId: next.id,
      actorId: actor.id,
    });
  notifyMentions(
    tx,
    actor,
    next,
    [next.description, next.acceptanceCriteria],
    [current.description, current.acceptanceCriteria],
  );
  return next;
}

export function updateIssue(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  { version, ...patch }: Editable & { version?: number | undefined },
): Promise<Issue> {
  return ctx.storage.transact('update issue', (tx) => {
    const current = findIssue(tx, idOrKey);
    if (version !== undefined && current.version !== version) throw versionConflict(current.key);
    return applyIssueChange(tx, actor, current, patch);
  });
}

/**
 * Places an issue between two others. Ranks order a whole project, so the board, where neighbours share a
 * status, and the backlog, where they do not, always agree.
 */
export function placeBetween(
  tx: Transaction,
  moved: Issue,
  beforeId: string | null | undefined,
  afterId: string | null | undefined,
): Issue {
  const others = tx
    .all('issues')
    .filter((i) => i.projectId === moved.projectId && i.id !== moved.id)
    .sort((a, b) => a.rank - b.rank);
  const at = (id: string | null | undefined) => (id ? others.findIndex((i) => i.id === id) : -1);
  // A neighbour may have been deleted in the meantime. Use whichever one is still there.
  const index = at(beforeId) >= 0 ? at(beforeId) + 1 : at(afterId);
  if (index < 0) return moved;

  const line = [...others.slice(0, index), moved, ...others.slice(index)];
  // Usually only the moved issue gets a new rank. When its neighbours leave no room, the stretch that is
  // spread out again grows on both sides until it has some.
  let [from, to] = [index, index];
  for (;;) {
    const count = to - from + 1;
    const above = line[from - 1]?.rank;
    const below = line[to + 1]?.rank;
    const start = above ?? (below ?? RANK_STEP * (count + 1)) - RANK_STEP * (count + 1);
    const step = below === undefined ? RANK_STEP : (below - start) / (count + 1);
    if (step >= MIN_RANK_GAP) {
      for (let i = from; i <= to; i++) {
        const issue = line[i]!;
        tx.put('issues', { ...issue, rank: start + step * (i - from + 1) });
      }
      return tx.get('issues', moved.id)!;
    }
    from = Math.max(0, from - 1);
    to = Math.min(line.length - 1, to + 1);
  }
}

/** Changes the status and, when neighbours are given, the position. */
export function moveIssue(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  input: {
    status: IssueStatus;
    beforeId?: string | null | undefined;
    afterId?: string | null | undefined;
    version?: number | undefined;
  },
): Promise<Issue> {
  return ctx.storage.transact('move issue', (tx) => {
    const current = findIssue(tx, idOrKey);
    if (input.version !== undefined && current.version !== input.version) throw versionConflict(current.key);
    const moved = applyIssueChange(tx, actor, current, { status: input.status });
    return placeBetween(tx, moved, input.beforeId, input.afterId);
  });
}

/** Deletes the issue with its subtasks, comments, worklogs and attachments. The audit history remains. */
export async function deleteIssue(ctx: AppContext, actor: MemberRecord, idOrKey: string): Promise<void> {
  const files = await ctx.storage.transact('delete issue', (tx) => {
    const issue = findIssue(tx, idOrKey);
    requireOpenProject(tx, issue.projectId);
    if (!canDeleteIssue(actor, issue))
      throw forbidden('Only the owner or the reporter can delete this issue');
    const doomed = new Set([issue.id]);
    for (const other of tx.all('issues'))
      if (other.parentId === issue.id && other.type === 'SUBTASK') doomed.add(other.id);

    const orphaned: string[] = [];
    for (const id of doomed) {
      const target = tx.get('issues', id)!;
      const sprint = tx.get('sprints', target.sprintId);
      if (sprint?.status === 'ACTIVE') changeSprint(tx, id, sprint.id, null);
      tx.delete('issues', id);
    }
    for (const other of tx.all('issues')) {
      const links = other.links.filter((l) => !doomed.has(l.issueId));
      const detached = other.parentId !== null && doomed.has(other.parentId);
      if (links.length !== other.links.length || detached)
        tx.put('issues', {
          ...other,
          links,
          parentId: detached ? null : other.parentId,
          version: other.version + 1,
        });
    }
    for (const c of tx.all('comments')) if (doomed.has(c.issueId)) tx.delete('comments', c.id);
    for (const w of tx.all('worklogs')) if (doomed.has(w.issueId)) tx.delete('worklogs', w.id);
    for (const a of tx.all('attachments'))
      if (a.issueId && doomed.has(a.issueId)) {
        tx.delete('attachments', a.id);
        orphaned.push(a.fileId);
      }
    recordActivity(tx, {
      actorId: actor.id,
      type: 'ISSUE_DELETED',
      summary: `deleted ${issue.key} "${issue.title}"`,
      issue,
    });
    return orphaned;
  });
  for (const fileId of files) await ctx.storage.removeFile(fileId);
}

export function linkIssues(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  input: { type: LinkType; issueId: string },
): Promise<Issue> {
  return ctx.storage.transact('link issues', (tx) => {
    const issue = findIssue(tx, idOrKey);
    const other = findIssue(tx, input.issueId);
    requireOpenProject(tx, issue.projectId);
    if (issue.id === other.id) throw badRequest('An issue cannot be linked to itself');
    const linked = (a: Issue, b: Issue) => a.links.some((l) => l.issueId === b.id && l.type === input.type);
    if (linked(issue, other) || linked(other, issue))
      throw conflict('These issues are already linked this way', 'ALREADY_LINKED');
    const next = tx.put('issues', {
      ...issue,
      links: [...issue.links, { id: newId('lnk'), type: input.type, issueId: other.id }],
      updatedAt: tx.now,
      version: issue.version + 1,
    });
    recordActivity(tx, {
      actorId: actor.id,
      type: 'ISSUE_LINKED',
      summary: `linked ${issue.key} to ${other.key}`,
      issue,
    });
    return next;
  });
}

/** `linkId` may be stored on either of the two issues. */
export function unlinkIssues(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  linkId: string,
): Promise<Issue> {
  return ctx.storage.transact('unlink issues', (tx) => {
    const issue = findIssue(tx, idOrKey);
    requireOpenProject(tx, issue.projectId);
    const holder = tx
      .all('issues')
      .find((i) => i.links.some((l) => l.id === linkId && (i.id === issue.id || l.issueId === issue.id)));
    if (!holder) throw notFound('Link');
    tx.put('issues', {
      ...holder,
      links: holder.links.filter((l) => l.id !== linkId),
      updatedAt: tx.now,
      version: holder.version + 1,
    });
    recordActivity(tx, {
      actorId: actor.id,
      type: 'ISSUE_UNLINKED',
      summary: `removed a link from ${issue.key}`,
      issue,
    });
    return tx.get('issues', issue.id)!;
  });
}
