import {
  ISSUE_STATUSES,
  PRIORITY_ORDER,
  extractText,
  isOverdue,
  type Issue,
  type IssueDetail,
  type IssueQuery,
  type IssueRef,
  type IssueRelation,
  type IssueSummary,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import type { ReadStore } from '../../integrations/storage/transaction';
import { notFound } from '../../lib/errors';
import { workspaceToday } from '../settings/settings.service';

/** Finds an issue by id or by key, such as WORK-001. */
export function findIssue(store: ReadStore, idOrKey: string): Issue {
  const issue =
    store.get('issues', idOrKey) ?? store.all('issues').find((i) => i.key === idOrKey.toUpperCase());
  if (!issue) throw notFound('Issue');
  return issue;
}

export const toIssueRef = (issue: Issue): IssueRef => ({
  id: issue.id,
  key: issue.key,
  title: issue.title,
  type: issue.type,
  status: issue.status,
  priority: issue.priority,
  assigneeId: issue.assigneeId,
});

interface Counters {
  comments: Map<string, number>;
  attachments: Map<string, number>;
  minutes: Map<string, number>;
  subtasks: Map<string, { total: number; done: number }>;
  blocked: Set<string>;
}

/** Per-issue counters, computed once per change rather than once per issue. */
function counters({ storage }: AppContext): Counters {
  return storage.derive('issue-counters', () => {
    const add = (map: Map<string, number>, key: string | null, amount: number) => {
      if (key) map.set(key, (map.get(key) ?? 0) + amount);
    };
    const result: Counters = {
      comments: new Map(),
      attachments: new Map(),
      minutes: new Map(),
      subtasks: new Map(),
      blocked: new Set(),
    };
    for (const c of storage.all('comments')) add(result.comments, c.issueId, 1);
    for (const a of storage.all('attachments')) add(result.attachments, a.issueId, 1);
    for (const w of storage.all('worklogs')) add(result.minutes, w.issueId, w.minutes);
    for (const issue of storage.all('issues')) {
      if (issue.parentId) {
        const progress = result.subtasks.get(issue.parentId) ?? { total: 0, done: 0 };
        progress.total++;
        if (issue.status === 'DONE') progress.done++;
        result.subtasks.set(issue.parentId, progress);
      }
      if (issue.status !== 'DONE')
        for (const link of issue.links) if (link.type === 'BLOCKS') result.blocked.add(link.issueId);
    }
    return result;
  });
}

export function toIssueSummary(ctx: AppContext, issue: Issue): IssueSummary {
  const c = counters(ctx);
  const { description: _description, acceptanceCriteria: _criteria, links: _links, ...rest } = issue;
  return {
    ...rest,
    commentCount: c.comments.get(issue.id) ?? 0,
    attachmentCount: c.attachments.get(issue.id) ?? 0,
    loggedMinutes: c.minutes.get(issue.id) ?? 0,
    subtasks: c.subtasks.get(issue.id) ?? { total: 0, done: 0 },
    blocked: issue.status !== 'DONE' && c.blocked.has(issue.id),
  };
}

export function toIssueDetail(ctx: AppContext, issue: Issue): IssueDetail {
  const { storage } = ctx;
  const c = counters(ctx);
  const parent = storage.get('issues', issue.parentId);
  const relations: IssueRelation[] = [];
  for (const link of issue.links) {
    const other = storage.get('issues', link.issueId);
    if (other)
      relations.push({ linkId: link.id, type: link.type, direction: 'OUTWARD', issue: toIssueRef(other) });
  }
  const children: Issue[] = [];
  for (const other of storage.all('issues')) {
    if (other.parentId === issue.id) children.push(other);
    for (const link of other.links)
      if (link.issueId === issue.id)
        relations.push({ linkId: link.id, type: link.type, direction: 'INWARD', issue: toIssueRef(other) });
  }
  return {
    ...issue,
    parent: parent ? toIssueRef(parent) : null,
    children: children.sort((a, b) => a.number - b.number).map(toIssueRef),
    relations,
    attachments: storage
      .all('attachments')
      .filter((a) => a.issueId === issue.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    commentCount: c.comments.get(issue.id) ?? 0,
    loggedMinutes: c.minutes.get(issue.id) ?? 0,
  };
}

const text = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
/** Missing dates sort last in ascending order. */
const date = (a: string | null, b: string | null) => (a ?? '9999').localeCompare(b ?? '9999');
const COMPARE: Record<NonNullable<IssueQuery['sort']>, (a: Issue, b: Issue) => number> = {
  rank: (a, b) => a.rank - b.rank,
  key: (a, b) => text(a.key, b.key),
  title: (a, b) => text(a.title, b.title),
  priority: (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority],
  status: (a, b) => ISSUE_STATUSES.indexOf(a.status) - ISSUE_STATUSES.indexOf(b.status),
  dueDate: (a, b) => date(a.dueDate, b.dueDate),
  updatedAt: (a, b) => text(a.updatedAt, b.updatedAt),
  createdAt: (a, b) => text(a.createdAt, b.createdAt),
};

const matchesAny = (wanted: string[] | undefined, values: readonly (string | null)[]) =>
  !wanted?.length || wanted.some((w) => values.includes(w === 'none' ? null : w));

export function listIssues(ctx: AppContext, query: IssueQuery): IssueSummary[] {
  const { storage } = ctx;
  const today = workspaceToday(storage, ctx.clock());
  const archived = new Set(
    storage
      .all('projects')
      .filter((p) => p.status === 'ARCHIVED')
      .map((p) => p.id),
  );
  const words = query.q?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const found = storage.all('issues').filter((issue) => {
    if (query.projectId ? issue.projectId !== query.projectId : archived.has(issue.projectId)) return false;
    if (!matchesAny(query.status, [issue.status])) return false;
    if (!matchesAny(query.type, [issue.type])) return false;
    if (!matchesAny(query.priority, [issue.priority])) return false;
    if (!matchesAny(query.assigneeId, [issue.assigneeId])) return false;
    if (!matchesAny(query.label, issue.labels)) return false;
    if (!matchesAny(query.component, issue.components)) return false;
    if (query.sprintId && issue.sprintId !== (query.sprintId === 'none' ? null : query.sprintId))
      return false;
    if (query.parentId && issue.parentId !== query.parentId) return false;
    if (query.overdue !== undefined && isOverdue(issue, today) !== query.overdue) return false;
    if (query.open !== undefined && (issue.status !== 'DONE') !== query.open) return false;
    if (words.length) {
      const haystack = `${issue.key} ${issue.title} ${issue.labels.join(' ')} ${extractText(issue.description)}`;
      const lower = haystack.toLowerCase();
      if (!words.every((w) => lower.includes(w))) return false;
    }
    return true;
  });
  const compare = COMPARE[query.sort ?? 'rank'];
  const direction = query.order === 'desc' ? -1 : 1;
  found.sort((a, b) => direction * compare(a, b) || a.rank - b.rank);
  return found.map((issue) => toIssueSummary(ctx, issue));
}
