import {
  type BulkDeleteResult,
  type BulkUpdateResult,
  type Issue,
  type MemberRecord,
  type SkippedIssue,
  type bulkUpdateSchema,
} from '@worknest/shared';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import type { Transaction } from '../../integrations/storage/transaction';
import { AppError, badRequest, notFound } from '../../lib/errors';
import { issueLink, notify } from '../notifications/notifications.service';
import { getConfig } from '../settings/settings.service';
import { planningPatch } from '../sprints/sprints.service';
import { applyIssueChange } from './issues.service';
import { moveToTrash, toTrashItem } from './trash.service';

type Change = z.output<typeof bulkUpdateSchema>['change'];
type Told = 'ISSUE_ASSIGNED' | 'STATUS_CHANGED';

/** Does something to each issue on its own. Where the rules forbid it, the issue stays as it is. */
function forEach(
  tx: Transaction,
  issues: { id: string; issue: Issue | undefined }[],
  work: (tx: Transaction, issue: Issue) => void,
): SkippedIssue[] {
  const skipped: SkippedIssue[] = [];
  for (const { id, issue } of issues) {
    try {
      if (!issue) throw notFound('Issue');
      tx.part((part) => work(part, issue));
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      skipped.push({ issueId: id, key: issue?.key ?? null, reason: error.message });
    }
  }
  return skipped;
}

function patchFor(tx: Transaction, issue: Issue, change: Change) {
  const { epicId, addLabels = [], removeLabels = [], sprintId, ...patch } = change;
  const parent: { parentId?: string | null } = {};
  if (epicId !== undefined) {
    if (issue.type === 'SUBTASK') throw badRequest('Subtasks belong to the epic of their parent', 'NO_EPIC');
    if (issue.type === 'EPIC') throw badRequest('An epic cannot be part of an epic', 'NO_EPIC');
    parent.parentId = epicId;
  }
  const labels = [...new Set([...issue.labels, ...addLabels])].filter((l) => !removeLabels.includes(l));
  if (labels.length > 20) throw badRequest('An issue can have 20 labels at most', 'TOO_MANY_LABELS');
  return {
    ...(sprintId === undefined ? {} : planningPatch(tx, issue, sprintId)),
    ...patch,
    ...parent,
    ...(addLabels.length || removeLabels.length ? { labels } : {}),
  };
}

/** One message per person about everything that concerns them, however many issues it was. */
function tell(tx: Transaction, actor: MemberRecord, events: Map<string, Map<Told, Issue[]>>) {
  const { statusLabels } = getConfig(tx);
  for (const [memberId, byType] of events) {
    // Work that is new for someone matters more than its status.
    const type: Told = byType.has('ISSUE_ASSIGNED') ? 'ISSUE_ASSIGNED' : 'STATUS_CHANGED';
    const issues = byType.get(type)!;
    const first = issues[0]!;
    const only = issues.length === 1;
    const keys = issues
      .slice(0, 5)
      .map((i) => i.key)
      .join(', ');
    const what = only ? first.key : `${issues.length} issues`;
    const project = tx.get('projects', first.projectId);
    notify(tx, [memberId], {
      type,
      title:
        type === 'ISSUE_ASSIGNED'
          ? `${actor.name} assigned ${what} to you`
          : `${what} moved to ${statusLabels[first.status]}`,
      detail: only ? first.title : issues.length > 5 ? `${keys} and ${issues.length - 5} more` : keys,
      link: only
        ? issueLink(first)
        : type === 'ISSUE_ASSIGNED'
          ? '/my-issues'
          : `/projects/${project?.key ?? ''}?tab=issues`,
      issueId: only ? first.id : null,
      actorId: actor.id,
    });
  }
}

export function bulkUpdate(
  ctx: AppContext,
  actor: MemberRecord,
  ids: string[],
  change: Change,
): Promise<BulkUpdateResult> {
  return ctx.storage.transact('change issues', (tx) => {
    const events = new Map<string, Map<Told, Issue[]>>();
    const issues = [...new Set(ids)].map((id) => ({ id, issue: tx.get('issues', id) }));
    const skipped = forEach(tx, issues, (part, issue) => {
      const told: { type: Told; recipients: (string | null)[] }[] = [];
      const next = applyIssueChange(part, actor, issue, patchFor(part, issue, change), (e) => told.push(e));
      for (const { type, recipients } of told)
        for (const person of new Set(recipients)) {
          if (!person) continue;
          const byType = events.get(person) ?? new Map<Told, Issue[]>();
          events.set(person, byType.set(type, [...(byType.get(type) ?? []), next]));
        }
    });
    tell(tx, actor, events);
    return { changed: issues.length - skipped.length, skipped };
  });
}

export function bulkDelete(ctx: AppContext, actor: MemberRecord, ids: string[]): Promise<BulkDeleteResult> {
  return ctx.storage.transact('delete issues', (tx) => {
    const chosen = new Set(ids);
    // Subtasks leave together with a parent that is also chosen. Epics go last and therefore come back
    // first, so that their issues find them again.
    const level = (issue: Issue | undefined) =>
      issue?.type === 'EPIC' ? 2 : issue?.type === 'SUBTASK' ? 1 : 0;
    const issues = [...chosen]
      .map((id) => ({ id, issue: tx.get('issues', id) }))
      .sort((a, b) => level(a.issue) - level(b.issue));
    const deleted: BulkDeleteResult['deleted'] = [];
    const skipped = forEach(tx, issues, (part, { id }) => {
      // Read again, because deleting the issues before may have changed links and parents.
      const issue = part.get('issues', id);
      if (issue) deleted.unshift(toTrashItem(moveToTrash(part, actor, issue)));
    });
    return { deleted, skipped };
  });
}
