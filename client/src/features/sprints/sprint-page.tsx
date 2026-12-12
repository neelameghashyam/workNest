import { daysBetween, formatDuration, type IssueSummary } from '@worknest/shared';
import { useNavigate, useParams } from 'react-router';
import { Link } from 'react-router';
import { NotFound } from '@/app/errors';
import { Page } from '@/app/page';
import { BurndownChart } from '@/components/charts/burndown-chart';
import { useToday } from '@/components/common/due-date';
import { Figures } from '@/components/common/figures';
import { ReadOnlyRichText } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Panel, Skeleton, SkeletonRows } from '@/components/ui/surface';
import { useIssues } from '@/features/issues/api';
import { IssueTable } from '@/features/issues/issue-table';
import { isOpen, useProject } from '@/features/projects/api';
import { ApiError } from '@/lib/api';
import { percent, plural } from '@/lib/format';
import { useBurndown, useSprint, useSprints } from './api';
import { SprintActions, SprintBadge, sprintDates } from './sprint-parts';

export function Component() {
  const id = useParams().id!;
  const navigate = useNavigate();
  const today = useToday();
  const { data: sprint, error, refetch } = useSprint(id);
  const { data: project } = useProject(sprint?.projectId);
  const { data: others = [] } = useSprints(sprint?.projectId);
  const burndown = useBurndown(id);
  const issues = useIssues({ projectId: sprint?.projectId, sort: 'status' }, Boolean(sprint));

  if (error instanceof ApiError && error.status === 404) return <NotFound what="sprint" />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!sprint || !project) return <SkeletonRows rows={8} className="p-6" />;

  const { totals, result } = sprint;
  // Issues that were carried over now belong to another sprint, so completed sprints use their frozen lists.
  const pick = (ids: string[]) => issues.data?.filter((i) => ids.includes(i.id)) ?? [];
  const groups: { title: string; list: IssueSummary[] }[] = result
    ? [
        { title: 'Finished', list: pick(result.completedIssueIds) },
        { title: 'Carried over', list: pick(result.carriedOverIssueIds) },
      ]
    : [{ title: 'Issues', list: issues.data?.filter((i) => i.sprintId === sprint.id) ?? [] }];
  const left = sprint.endDate ? daysBetween(today, sprint.endDate) : null;

  return (
    <Page
      title={sprint.name}
      crumbs={[
        { label: project.name, to: `/projects/${project.key}` },
        { label: 'Sprints', to: `/sprints?project=${project.key}` },
      ]}
      heading={
        <div className="flex items-center gap-2.5">
          <h1 className="text-xl">{sprint.name}</h1>
          <SprintBadge status={sprint.status} />
        </div>
      }
      description={sprintDates(sprint)}
      actions={
        <>
          {sprint.status === 'ACTIVE' && (
            <Button size="sm" asChild>
              <Link to={`/boards?project=${project.key}`}>Open board</Link>
            </Button>
          )}
          <SprintActions
            sprint={sprint}
            disabled={!isOpen(project)}
            busy={others.some((s) => s.status === 'ACTIVE' && s.id !== sprint.id)}
            onDeleted={() => void navigate(`/sprints?project=${project.key}`)}
          />
        </>
      }
    >
      <Figures
        items={[
          { label: 'Issues done', value: `${totals.done} of ${totals.issues}` },
          { label: 'Points done', value: `${totals.donePoints} of ${totals.points}` },
          { label: 'Complete', value: `${percent(totals.done, totals.issues)}%` },
          ...(sprint.status === 'ACTIVE' && left !== null
            ? [
                {
                  label: 'Time left',
                  value:
                    left < 0 ? `${plural(-left, 'day')} over` : left === 0 ? 'Last day' : plural(left, 'day'),
                  tone: left < 0 ? ('danger' as const) : undefined,
                },
              ]
            : []),
          ...(totals.estimateMinutes
            ? [{ label: 'Estimated', value: formatDuration(totals.estimateMinutes) }]
            : []),
        ]}
      />
      <ReadOnlyRichText doc={sprint.goal} className="max-w-3xl" />
      {sprint.status !== 'PLANNED' &&
        (burndown.data ? (
          <BurndownChart report={burndown.data} />
        ) : burndown.error ? (
          <ErrorState error={burndown.error} onRetry={() => void burndown.refetch()} />
        ) : (
          <Skeleton className="h-72" />
        ))}
      {groups.map(({ title, list }) => (
        <Panel key={title} title={`${title} (${list.length})`}>
          {issues.isPending ? (
            <SkeletonRows />
          ) : list.length ? (
            <IssueTable issues={list} />
          ) : (
            <EmptyState compact title={title === 'Issues' ? 'This sprint has no issues yet' : 'None'} />
          )}
        </Panel>
      ))}
    </Page>
  );
}
