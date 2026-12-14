import { canTransition } from '@worknest/shared';
import type {
  ActivityEvent,
  Attachment,
  BulkDeleteResult,
  BulkUpdateInput,
  BulkUpdateResult,
  Comment,
  CreateIssueInput,
  EpicRef,
  Issue,
  IssueDetail,
  IssueSummary,
  LinkType,
  MoveIssueInput,
  PlanIssuesInput,
  RichTextDoc,
  SessionInfo,
  SkippedIssue,
  TrashItem,
  UpdateIssueInput,
} from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, ApiError } from '@/lib/api';
import { plural } from '@/lib/format';
import { offerUndo } from '@/features/trash/undo';
import { poll, queryClient, refreshWork } from '@/lib/query';

export interface IssueFilters {
  projectId?: string | undefined;
  status?: string[];
  type?: string[];
  priority?: string[];
  assigneeId?: string[];
  label?: string[];
  component?: string[];
  epicId?: string[];
  sprintId?: string;
  parentId?: string;
  overdue?: boolean;
  open?: boolean;
  q?: string;
  sort?: string;
  order?: string;
}

export const useIssues = (filters: IssueFilters, enabled = true) =>
  useQuery({
    queryKey: ['issues', filters],
    queryFn: () => api.get<IssueSummary[]>('/issues', { ...filters }),
    enabled,
    refetchInterval: poll,
    // Changing a filter keeps the list in place. Another project starts empty.
    placeholderData: (previous, query) =>
      (query?.queryKey[1] as IssueFilters | undefined)?.projectId === filters.projectId
        ? previous
        : undefined,
  });

/** Epics with their progress, of one project or of all open ones. */
export const useEpics = (projectId?: string) => useIssues({ projectId, type: ['EPIC'], sort: 'rank' });

const detailKey = (key: string) => ['issue', key.toUpperCase()];
export const useIssue = (key: string) =>
  useQuery({
    queryKey: detailKey(key),
    queryFn: () => api.get<IssueDetail>(`/issues/${encodeURIComponent(key)}`),
    refetchInterval: poll,
  });

// ── Cache ──────────────────────────────────────────────────────────────────

type Fields = Partial<Issue>;
export type IssueLike = Pick<Issue, 'id' | 'key' | 'version'> & Fields;

function cachedEpic(id: string | null): EpicRef | null {
  for (const [, list] of queryClient.getQueriesData<IssueSummary[]>({ queryKey: ['issues'] })) {
    const epic = list?.find((i) => i.id === id && i.type === 'EPIC');
    if (epic) return { id: epic.id, key: epic.key, title: epic.title };
  }
  return null;
}

/** Shows a change in every list before the server has confirmed it. */
export function patchCached(id: string, patch: Fields) {
  const epic = patch.parentId === undefined ? null : cachedEpic(patch.parentId);
  // Subtasks move to another epic together with their parent.
  const apply = (i: IssueSummary): IssueSummary =>
    i.id === id
      ? { ...i, ...patch, ...(patch.parentId === undefined || i.type === 'SUBTASK' ? {} : { epic }) }
      : patch.parentId !== undefined && i.type === 'SUBTASK' && i.parentId === id
        ? { ...i, epic }
        : i;
  queryClient.setQueriesData<IssueSummary[]>({ queryKey: ['issues'] }, (list) => list?.map(apply));
  queryClient.setQueriesData<IssueDetail>({ queryKey: ['issue'] }, (issue) =>
    issue?.id === id ? { ...issue, ...patch } : issue,
  );
}

const cachedDetail = (id: string) =>
  queryClient.getQueriesData<IssueDetail>({ queryKey: ['issue'] }).find(([, data]) => data?.id === id)?.[1];

function cachedVersion(id: string): number {
  let version = cachedDetail(id)?.version ?? 0;
  for (const [, list] of queryClient.getQueriesData<IssueSummary[]>({ queryKey: ['issues'] }))
    version = Math.max(version, list?.find((i) => i.id === id)?.version ?? 0);
  return version;
}

/** Changes to one issue are sent one after another, so each carries the version the previous one produced. */
const queues = new Map<string, { tail: Promise<unknown>; waiting: number }>();
async function inOrder<T>(id: string, task: () => Promise<T>): Promise<T> {
  const queue = queues.get(id) ?? { tail: Promise.resolve(), waiting: 0 };
  queues.set(id, queue);
  queue.waiting++;
  const run = queue.tail.then(task, task);
  queue.tail = run;
  try {
    return await run;
  } finally {
    if (--queue.waiting === 0) queues.delete(id);
  }
}

function store(detail: IssueDetail) {
  // While later changes are still waiting, only the version is news. The rest would undo them on screen.
  if ((queues.get(detail.id)?.waiting ?? 0) > 1) return patchCached(detail.id, { version: detail.version });
  const { description: _d, acceptanceCriteria: _a, links: _l, ...fields } = detail;
  queryClient.setQueryData(detailKey(detail.key), detail);
  queryClient.setQueriesData<IssueSummary[]>({ queryKey: ['issues'] }, (list) =>
    list?.map((i) =>
      i.id === detail.id
        ? {
            ...i,
            ...Object.fromEntries(Object.entries(fields).filter(([field]) => field in i)),
          }
        : i,
    ),
  );
}

/** New labels join the workspace list on the server, which arrives with the session. */
const refreshLabels = (labels: unknown) => {
  if (Array.isArray(labels) && labels.length) void queryClient.invalidateQueries({ queryKey: ['session'] });
};

const settle = () => {
  // Refetching while other changes are on their way would briefly show old values.
  if (queryClient.isMutating() <= 1) void refreshWork();
};

// ── Changes ────────────────────────────────────────────────────────────────

const LONG_TEXT = ['description', 'acceptanceCriteria'] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

interface Change {
  issue: IssueLike;
  patch: Omit<UpdateIssueInput, 'version'>;
}

/**
 * Sends a change. If someone else saved the issue in the meantime, the change still goes through as long
 * as they did not touch the same fields. `issue` holds the values that were on screen.
 */
async function sendChange({ issue, patch }: Change): Promise<IssueDetail> {
  const fields = (Object.keys(patch) as (keyof Issue)[]).filter((f) => f in issue);
  const cached = cachedDetail(issue.id);
  if (cached && LONG_TEXT.some((f) => fields.includes(f) && !same(cached[f], issue[f])))
    throw new ApiError(409, 'VERSION_CONFLICT', 'Someone else changed this text while you were editing.');
  const put = (version: number) => api.put<IssueDetail>(`/issues/${issue.id}`, { ...patch, version });
  try {
    return await put(Math.max(issue.version, cachedVersion(issue.id)));
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'VERSION_CONFLICT') throw error;
    const fresh = await api.get<IssueDetail>(`/issues/${issue.id}`);
    if (fields.some((f) => !same(fresh[f], issue[f]))) {
      queryClient.setQueryData(detailKey(fresh.key), fresh);
      throw error;
    }
    return put(fresh.version);
  }
}

export const useUpdateIssue = (silent = false) =>
  useMutation({
    mutationKey: ['change-issue'],
    meta: { silent },
    mutationFn: (change: Change) =>
      inOrder(change.issue.id, () => sendChange(change).then((d) => (store(d), d))),
    onMutate: async ({ issue, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['issues'] });
      await queryClient.cancelQueries({ queryKey: ['issue'] });
      const quick = Object.entries(patch).filter(([f]) => !LONG_TEXT.includes(f as never));
      const undo = Object.fromEntries(quick.map(([f]) => [f, issue[f as keyof Issue]])) as Fields;
      patchCached(issue.id, Object.fromEntries(quick) as Fields);
      return { undo };
    },
    onSuccess: (_detail, { patch }) => refreshLabels(patch.labels),
    onError: (_error, { issue }, context) => {
      if (context) patchCached(issue.id, context.undo);
    },
    onSettled: settle,
  });

export const useMoveIssue = () =>
  useMutation({
    mutationKey: ['change-issue'],
    mutationFn: ({ issue, rank: _rank, ...move }: MoveIssueInput & { issue: IssueLike; rank: number }) =>
      inOrder(issue.id, () =>
        api.patch<IssueDetail>(`/issues/${issue.id}/status`, move).then((d) => (store(d), d)),
      ),
    onMutate: async ({ issue, status, rank }) => {
      await queryClient.cancelQueries({ queryKey: ['issues'] });
      patchCached(issue.id, { status, rank });
    },
    onError: (_error, { issue }) => patchCached(issue.id, { status: issue.status!, rank: issue.rank! }),
    onSettled: settle,
  });

export const useCreateIssue = (silent = false) =>
  useMutation({
    mutationFn: (input: CreateIssueInput) => api.post<IssueDetail>('/issues', input),
    meta: { silent },
    onSuccess: (_issue, { labels }) => refreshLabels(labels),
    // Counts as saving until the lists show it.
    onSettled: () => refreshWork(),
  });
export const useDeleteIssue = () =>
  useMutation({
    mutationFn: (issue: IssueLike) => api.delete<TrashItem>(`/issues/${issue.id}`),
    onSuccess: (item, issue) => {
      offerUndo([item]);
      queryClient.removeQueries({ queryKey: detailKey(issue.key) });
      void refreshWork();
    },
  });
export const usePlanIssues = () =>
  useMutation({
    mutationKey: ['change-issue'],
    mutationFn: ({ rank: _rank, ...plan }: PlanIssuesInput & { rank?: number }) =>
      api.post<IssueSummary[]>('/sprints/plan', plan),
    onMutate: async ({ issueIds, sprintId, rank }) => {
      await queryClient.cancelQueries({ queryKey: ['issues'] });
      for (const id of issueIds) patchCached(id, { sprintId, ...(rank === undefined ? {} : { rank }) });
    },
    onSettled: settle,
  });

/** Says which issues were left as they are, grouped by reason. */
function reportSkipped(skipped: SkippedIssue[], changed: number, verb: string) {
  if (!skipped.length) return;
  const reasons = [...Map.groupBy(skipped, (s) => s.reason)].map(([reason, issues]) => {
    const keys = issues.map((s) => s.key ?? 'A deleted issue');
    const more = keys.length > 6 ? ` and ${keys.length - 6} more` : '';
    return `${keys.slice(0, 6).join(', ')}${more}: ${reason}.`;
  });
  toast.warning(`${plural(changed, 'issue')} ${verb}, ${skipped.length} not`, {
    description: reasons.join(' '),
    duration: 15_000,
    closeButton: true,
  });
}

interface BulkChange {
  issues: IssueSummary[];
  change: BulkUpdateInput['change'];
}
/** What the change means for one issue, as far as it is certain before the server has checked it. */
function expected(issue: IssueSummary, change: BulkChange['change']): Fields {
  const plannable = issue.type !== 'EPIC' && issue.type !== 'SUBTASK';
  const { sprintId, epicId, addLabels, removeLabels, status, ...rest } = change;
  const config = queryClient.getQueryData<SessionInfo>(['session'])?.config;
  const fields: Fields = { ...(rest as Fields) };
  if (status && config && canTransition(config, issue.status, status)) fields.status = status;
  if (plannable && sprintId !== undefined) fields.sprintId = sprintId;
  if (plannable && epicId !== undefined) fields.parentId = epicId;
  if (addLabels ?? removeLabels)
    fields.labels = [...new Set([...issue.labels, ...(addLabels ?? [])])].filter(
      (l) => !removeLabels?.includes(l),
    );
  return fields;
}
export const useBulkUpdate = () =>
  useMutation({
    mutationKey: ['change-issue'],
    mutationFn: ({ issues, change }: BulkChange) =>
      api.post<BulkUpdateResult>('/issues/bulk', { issueIds: issues.map((i) => i.id), change }),
    onMutate: async ({ issues, change }) => {
      await queryClient.cancelQueries({ queryKey: ['issues'] });
      for (const issue of issues) patchCached(issue.id, expected(issue, change));
    },
    onSuccess: ({ changed, skipped }, { change }) => {
      refreshLabels(change.addLabels);
      reportSkipped(skipped, changed, 'changed');
    },
    onSettled: settle,
  });
export const useBulkDelete = () =>
  useMutation({
    mutationFn: (issueIds: string[]) => api.post<BulkDeleteResult>('/issues/bulk-delete', { issueIds }),
    onSuccess: ({ deleted, skipped }) => {
      if (deleted.length) offerUndo(deleted);
      reportSkipped(skipped, deleted.length, 'deleted');
      void refreshWork();
    },
  });

// ── Links, comments, attachments, history ──────────────────────────────────

export const useLinkIssue = () =>
  useMutation({
    mutationFn: ({ from, ...link }: { from: string; type: LinkType; issueId: string }) =>
      api.post(`/issues/${from}/links`, link),
    onSettled: () => void refreshWork(),
  });
export const useUnlinkIssue = () =>
  useMutation({
    mutationFn: ({ from, linkId }: { from: string; linkId: string }) =>
      api.delete(`/issues/${from}/links/${linkId}`),
    onSettled: () => void refreshWork(),
  });

export const useComments = (issueId: string) =>
  useQuery({
    queryKey: ['comments', issueId],
    queryFn: () => api.get<Comment[]>(`/issues/${issueId}/comments`),
    refetchInterval: poll,
  });
const refreshComments = (issueId: string) => {
  void refreshWork();
  return queryClient.invalidateQueries({ queryKey: ['comments', issueId] });
};

/** Text of a comment that could not be saved. Kept here, so it survives closing the issue. */
const unsentKey = (issueId: string) => ['unsent-comment', issueId];
export const useUnsentComment = (issueId: string) =>
  useQuery<RichTextDoc | null>({
    queryKey: unsentKey(issueId),
    queryFn: () => null,
    initialData: null,
    staleTime: Infinity,
    gcTime: Infinity,
  }).data;
export const clearUnsentComment = (issueId: string) => queryClient.setQueryData(unsentKey(issueId), null);

const PENDING = 'pending-';
export const isPendingComment = (comment: Comment) => comment.id.startsWith(PENDING);
export const useAddComment = (issueId: string, authorId: string) =>
  useMutation({
    mutationFn: (body: RichTextDoc) => api.post<Comment>(`/issues/${issueId}/comments`, { body }),
    // Shown at once, marked as not saved yet.
    onMutate: async (body) => {
      const queryKey = ['comments', issueId];
      await queryClient.cancelQueries({ queryKey });
      clearUnsentComment(issueId);
      const draft: Comment = {
        id: PENDING + crypto.randomUUID(),
        issueId,
        authorId,
        body,
        createdAt: new Date().toISOString(),
        editedAt: null,
        version: 0,
      };
      queryClient.setQueryData<Comment[]>(queryKey, (list = []) => [...list, draft]);
      return { id: draft.id };
    },
    onError: (_error, body, context) => {
      queryClient.setQueryData<Comment[]>(['comments', issueId], (list) =>
        list?.filter((c) => c.id !== context?.id),
      );
      queryClient.setQueryData(unsentKey(issueId), body);
    },
    onSettled: () => refreshComments(issueId),
  });
export const useEditComment = (issueId: string) =>
  useMutation({
    mutationFn: ({ id, ...input }: { id: string; body: RichTextDoc; version: number }) =>
      api.put<Comment>(`/comments/${id}`, input),
    onSettled: () => refreshComments(issueId),
  });
export const useDeleteComment = (issueId: string) =>
  useMutation({
    mutationFn: (id: string) => api.delete(`/comments/${id}`),
    onSettled: () => refreshComments(issueId),
  });

export const useUploadAttachment = () =>
  useMutation({
    mutationFn: ({ file, issueId }: { file: File; issueId: string }) => {
      const form = new FormData();
      form.set('issueId', issueId);
      form.set('file', file);
      return api.post<Attachment>('/attachments', form);
    },
    onSettled: () => void refreshWork(),
  });
export const useDeleteAttachment = () =>
  useMutation({
    mutationFn: (id: string) => api.delete(`/attachments/${id}`),
    onSettled: () => void refreshWork(),
  });

export const useIssueActivity = (issueId: string) =>
  useQuery({
    queryKey: ['activity', 'issue', issueId],
    queryFn: () => api.get<ActivityEvent[]>(`/issues/${issueId}/activity`),
  });
