import { PRIORITY_ORDER, type IssueSummary } from '@worknest/shared';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { ErrorState, Notice, Skeleton } from '@/components/ui/surface';
import { useIssues, type IssueFilters } from '@/features/issues/api';
import { IssueFilterBar } from '@/features/issues/issue-filter-bar';
import { useIssueFilters } from '@/features/issues/use-issue-filters';
import { isOpen, useCurrentProject } from '@/features/projects/api';
import { NoProject } from '@/features/projects/no-project';
import { useSprints } from '@/features/sprints/api';
import { formatDay } from '@/lib/format';
import { useStoredState } from '@/lib/use-stored-state';
import { Board, type BoardGroup } from './board';

const SORTS = [
  { value: 'rank', label: 'My order' },
  { value: 'priority', label: 'Priority' },
  { value: 'dueDate', label: 'Due date' },
  { value: 'updatedAt', label: 'Last change' },
] as const;
type Sort = (typeof SORTS)[number]['value'];
const COMPARE: Record<Sort, (a: IssueSummary, b: IssueSummary) => number> = {
  rank: (a, b) => a.rank - b.rank,
  priority: (a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.rank - b.rank,
  dueDate: (a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.rank - b.rank,
  updatedAt: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
};
const GROUPS: { value: BoardGroup; label: string }[] = [
  { value: 'none', label: 'Nothing' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'priority', label: 'Priority' },
];

export function Component() {
  const { project, isPending, error: projectError, refetch: retryProjects } = useCurrentProject();
  const { data: sprints } = useSprints(project?.id);
  const state = useIssueFilters();
  const [params] = useSearchParams();
  const [sort, setSort] = useStoredState<Sort>('board-sort', 'rank');
  const [group, setGroup] = useStoredState<BoardGroup>('board-group', 'none');

  const active = sprints?.find((s) => s.status === 'ACTIVE');
  const sprint = active && params.get('scope') !== 'all' ? active : undefined;
  const filters: IssueFilters = { ...state.filters, projectId: project?.id, sort: 'rank' };
  if (sprint) filters.sprintId = sprint.id;
  const { data, error, refetch } = useIssues(filters, Boolean(project && sprints));
  const wanted = state.filters.type;
  const issues = useMemo(
    () =>
      data
        // Epics and subtasks are followed through their parent or children, unless someone asks for them.
        ?.filter((i) => (i.type !== 'EPIC' && i.type !== 'SUBTASK') || wanted?.includes(i.type))
        .sort(COMPARE[sort]),
    [data, sort, wanted],
  );

  if (!project)
    return (
      <NoProject
        title="Board"
        loading={isPending}
        error={projectError}
        onRetry={() => void retryProjects()}
      />
    );
  const readOnly = !isOpen(project);
  return (
    <Page
      title="Board"
      width="full"
      crumbs={[{ label: project.name, to: `/projects/${project.key}` }]}
      description={
        sprint
          ? `${sprint.name}, ${formatDay(sprint.startDate)} to ${formatDay(sprint.endDate)}`
          : sprints && 'All issues of the project'
      }
      actions={
        <>
          {active && (
            <Select
              aria-label="Issues to show"
              className="w-44"
              value={sprint ? 'sprint' : 'all'}
              onChange={(scope) => state.set({ scope: scope === 'all' ? 'all' : null })}
              options={[
                { value: 'sprint', label: active.name },
                { value: 'all', label: 'All issues' },
              ]}
            />
          )}
          {sprint && (
            <Button asChild>
              <Link to={`/sprints/${sprint.id}`}>Sprint details</Link>
            </Button>
          )}
        </>
      }
    >
      {readOnly && <Notice>This project is archived, so the board cannot be changed.</Notice>}
      <IssueFilterBar state={state} projectId={project.id} hide={['status', 'sprint']}>
        <Select
          variant="filter"
          prefix="Group by"
          aria-label="Group by"
          value={group}
          onChange={setGroup}
          options={GROUPS}
        />
        <Select
          variant="filter"
          prefix="Sort by"
          aria-label="Sort by"
          value={sort}
          onChange={setSort}
          options={SORTS}
        />
      </IssueFilterBar>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !issues ? (
        <div role="status" aria-label="Loading the board" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-72 rounded-md bg-sunken" />
          ))}
        </div>
      ) : (
        <Board
          project={project}
          issues={issues}
          group={group}
          manual={sort === 'rank'}
          sprintId={sprint?.id ?? null}
          readOnly={readOnly}
        />
      )}
    </Page>
  );
}
