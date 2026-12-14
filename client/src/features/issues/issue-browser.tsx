import { CircleDashed } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { useIssues, type IssueFilters } from './api';
import { GROUPS } from './group-issues';
import { IssueFilterBar } from './issue-filter-bar';
import { IssueTable } from './issue-table';
import { useIssueFilters, type ListFilter } from './use-issue-filters';

/** Filter bar and table over a fixed set of issues, such as one project or one person. */
export function IssueBrowser({
  scope,
  hide = [],
  empty,
}: {
  scope: IssueFilters;
  hide?: ListFilter[];
  /** Shown when there is nothing even without filters. */
  empty: ReactNode;
}) {
  const state = useIssueFilters();
  const sort = state.sort ?? 'updatedAt';
  const order = state.sort ? state.order : 'desc';
  const { data, error, refetch, isPlaceholderData } = useIssues({ ...scope, ...state.filters, sort, order });
  const groups = GROUPS.filter((g) => g.value !== 'project' || !scope.projectId);
  return (
    <div className="flex flex-col gap-3">
      <IssueFilterBar state={state} projectId={scope.projectId} hide={hide}>
        <Select
          variant="filter"
          aria-label="Group by"
          prefix="Group by"
          value={state.group}
          onChange={(group) => state.set({ group: group === 'none' ? null : group })}
          options={groups as { value: string; label: string }[]}
        />
      </IssueFilterBar>
      <Panel className={isPlaceholderData ? 'opacity-60' : ''}>
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <SkeletonRows rows={8} />
        ) : data.length ? (
          <IssueTable
            issues={data}
            sort={sort}
            order={order}
            onSort={(next, direction) => state.set({ sort: next, order: direction })}
            group={state.group}
            projectId={scope.projectId}
            selectable
          />
        ) : state.active ? (
          <EmptyState
            icon={CircleDashed}
            title="No issues match these filters"
            action={<Button onClick={state.clear}>Clear filters</Button>}
          />
        ) : (
          empty
        )}
      </Panel>
    </div>
  );
}
