import type { IssueSummary } from '@worknest/shared';
import { ArrowDown, ArrowUp, Ban, CircleCheckBig, MessageSquare, Paperclip } from 'lucide-react';
import { useState } from 'react';
import { DueDate } from '@/components/common/due-date';
import { TypeIcon } from '@/components/common/glyphs';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/menu';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { plural, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useUpdateIssue } from './api';
import { AssigneeSelect, PrioritySelect, StatusSelect } from './fields';
import { useGroupIssues } from './group-issues';
import { IssueLink } from './issue-link';

/** Small counters after a title: blocked, subtasks, comments, files. */
export function IssueSigns({ issue }: { issue: IssueSummary }) {
  const { progress, commentCount, attachmentCount } = issue;
  return (
    <span className="tnum flex shrink-0 items-center gap-2 text-xs text-ink-3 [&_svg]:size-3.5">
      {issue.blocked && (
        <Tip content="Blocked by another issue">
          <Ban className="text-danger" role="img" aria-label="Blocked" />
        </Tip>
      )}
      {progress.total > 0 && (
        <span
          className="flex items-center gap-1"
          title={`${progress.done} of ${plural(progress.total, issue.type === 'EPIC' ? 'issue' : 'subtask')} done`}
        >
          <CircleCheckBig aria-hidden /> {progress.done}/{progress.total}
        </span>
      )}
      {commentCount > 0 && (
        <span className="flex items-center gap-1" title={`${commentCount} comments`}>
          <MessageSquare aria-hidden /> {commentCount}
        </span>
      )}
      {attachmentCount > 0 && (
        <span className="flex items-center gap-1" title={`${attachmentCount} files`}>
          <Paperclip aria-hidden /> {attachmentCount}
        </span>
      )}
    </span>
  );
}

const COLUMNS = [
  { sort: 'key', label: 'Key', className: 'w-24' },
  { sort: 'title', label: 'Title', className: 'min-w-64' },
  { sort: 'status', label: 'Status', className: 'w-36' },
  { sort: 'priority', label: 'Priority', className: 'w-32' },
  { sort: null, label: 'Assignee', className: 'w-44' },
  { sort: 'dueDate', label: 'Due', className: 'w-24' },
  { sort: 'updatedAt', label: 'Updated', className: 'w-28' },
];
const PAGE = 100;

export function IssueTable({
  issues,
  sort,
  order = 'asc',
  onSort,
  group = 'none',
  projectId,
}: {
  issues: IssueSummary[];
  sort?: string | null;
  order?: 'asc' | 'desc';
  onSort?: (sort: string, order: 'asc' | 'desc') => void;
  group?: string;
  /** Set when all issues belong to one project. */
  projectId?: string | undefined;
}) {
  const update = useUpdateIssue();
  const groupIssues = useGroupIssues(projectId);
  const [limit, setLimit] = useState(PAGE);
  const shown = issues.slice(0, limit);
  return (
    <>
      <Table className="table-fixed min-w-200">
        <thead>
          <tr>
            {COLUMNS.map((column) => {
              const active = column.sort !== null && column.sort === sort;
              const Arrow = order === 'asc' ? ArrowUp : ArrowDown;
              return (
                <Th
                  key={column.label}
                  className={column.className}
                  aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : undefined}
                >
                  {column.sort && onSort ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 hover:text-ink"
                      onClick={() => onSort(column.sort, active && order === 'asc' ? 'desc' : 'asc')}
                    >
                      {column.label} {active && <Arrow className="size-3" aria-hidden />}
                    </button>
                  ) : (
                    column.label
                  )}
                </Th>
              );
            })}
          </tr>
        </thead>
        {groupIssues(shown, group).map((g) => (
          <tbody key={g.key}>
            {group !== 'none' && (
              <tr>
                <th
                  scope="rowgroup"
                  colSpan={COLUMNS.length}
                  className="h-8 border-b border-line bg-sunken/60 px-3 text-left text-sm font-medium"
                >
                  <span className="flex items-center gap-2">
                    {g.icon} {g.label} <span className="tnum font-normal text-ink-3">{g.issues.length}</span>
                    {g.note && <span className="tnum text-xs font-normal text-ink-3">{g.note}</span>}
                  </span>
                </th>
              </tr>
            )}
            {g.issues.map((issue) => (
              <Tr key={issue.id}>
                <Td>
                  <span className="flex items-center gap-2 font-mono text-xs whitespace-nowrap text-ink-3">
                    <TypeIcon type={issue.type} label /> {issue.key}
                  </span>
                </Td>
                <Td>
                  <span className="flex min-w-0 items-center gap-3">
                    <IssueLink
                      issueKey={issue.key}
                      className={cn('truncate hover:underline', issue.status === 'DONE' && 'text-ink-3')}
                    >
                      {issue.title}
                    </IssueLink>
                    <IssueSigns issue={issue} />
                  </span>
                </Td>
                <Td className="px-1.5">
                  <StatusSelect
                    variant="plain"
                    aria-label={`Status of ${issue.key}`}
                    value={issue.status}
                    onChange={(status) => update.mutate({ issue, patch: { status } })}
                  />
                </Td>
                <Td className="px-1.5">
                  <PrioritySelect
                    variant="plain"
                    aria-label={`Priority of ${issue.key}`}
                    value={issue.priority}
                    onChange={(priority) => update.mutate({ issue, patch: { priority } })}
                  />
                </Td>
                <Td className="px-1.5">
                  <AssigneeSelect
                    variant="plain"
                    aria-label={`Assignee of ${issue.key}`}
                    value={issue.assigneeId}
                    onChange={(assigneeId) => update.mutate({ issue, patch: { assigneeId } })}
                  />
                </Td>
                <Td>
                  <DueDate date={issue.dueDate} status={issue.status} />
                </Td>
                <Td className="truncate text-ink-3">{timeAgo(issue.updatedAt)}</Td>
              </Tr>
            ))}
          </tbody>
        ))}
      </Table>
      {issues.length > limit && (
        <div className="flex items-center justify-center gap-3 border-t border-line py-2 text-sm text-ink-3">
          Showing {limit} of {issues.length}
          <Button size="sm" onClick={() => setLimit(limit + PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}
