import { daysBetween, formatDuration } from '@worknest/shared';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { BarList } from '@/components/charts/bar-list';
import { useToday } from '@/components/common/due-date';
import { Figures } from '@/components/common/figures';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { EmptyState, ErrorState, Panel, Progress, Skeleton, SkeletonRows } from '@/components/ui/surface';
import { ActivityList } from '@/features/activity/activity-list';
import { useSession } from '@/features/auth/session';
import { useOpenCreateIssue } from '@/features/issues/create-issue';
import { IssueLines } from '@/features/issues/issue-lines';
import { useProjects } from '@/features/projects/api';
import { ProjectDialog } from '@/features/projects/project-dialog';
import { usePersonalDashboard, useTeamDashboard } from '@/features/reports/api';
import { PriorityBreakdown, StatusBreakdown } from '@/features/reports/breakdowns';
import { WorklogDialog } from '@/features/worklogs/worklog-dialog';
import { percent, plural } from '@/lib/format';

const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="text-sm font-normal text-ink-3 hover:text-ink hover:underline">
    {children}
  </Link>
);

const Columns = ({ main, side }: { main: ReactNode; side: ReactNode }) => (
  <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
    <div className="flex min-w-0 flex-col gap-5">{main}</div>
    <div className="flex min-w-0 flex-col gap-5">{side}</div>
  </div>
);

const Loading = () => (
  <div className="flex flex-col gap-5" role="status" aria-label="Loading">
    <Skeleton className="h-16" />
    <Panel>
      <SkeletonRows rows={8} />
    </Panel>
  </div>
);

function MyWork() {
  const { data, error, refetch } = usePersonalDashboard(true);
  const createIssue = useOpenCreateIssue();
  const { member } = useSession();
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  const { counts } = data;
  return (
    <div className="flex flex-col gap-5">
      <Figures
        items={[
          { label: 'Open', value: counts.open, to: '/my-issues' },
          { label: 'In progress', value: counts.inProgress },
          {
            label: 'Overdue',
            value: counts.overdue,
            tone: counts.overdue ? 'danger' : undefined,
            to: '/my-issues?overdue=1',
          },
          { label: 'Finished this week', value: counts.completedThisWeek, to: '/my-issues?show=done' },
          { label: 'Logged this week', value: formatDuration(data.loggedThisWeek), to: '/time' },
        ]}
      />
      <Columns
        main={
          <Panel
            title="Assigned to you"
            actions={counts.open > data.assigned.length && <More to="/my-issues">All {counts.open}</More>}
          >
            {data.assigned.length ? (
              <IssueLines issues={data.assigned} />
            ) : (
              <EmptyState
                compact
                title="Nothing on your list"
                action={
                  <Button onClick={() => createIssue({ assigneeId: member.id })}>Create an issue</Button>
                }
              >
                Pick something from the backlog, or write down what comes next.
              </EmptyState>
            )}
          </Panel>
        }
        side={
          <>
            <Panel title="Due in the next two weeks" actions={<More to="/calendar">Calendar</More>}>
              {data.upcoming.length ? (
                <IssueLines issues={data.upcoming} />
              ) : (
                <EmptyState compact title="No deadlines ahead" />
              )}
            </Panel>
            <Panel title="Recent activity" actions={<More to="/activity">All</More>}>
              <ActivityList events={data.recentActivity.slice(0, 8)} compact className="px-4 py-2" />
            </Panel>
          </>
        }
      />
    </div>
  );
}

function SprintLines({
  sprints,
}: {
  sprints: NonNullable<ReturnType<typeof useTeamDashboard>['data']>['activeSprints'];
}) {
  const today = useToday();
  const { data: projects } = useProjects();
  return (
    <ul className="divide-y divide-line">
      {sprints.map((sprint) => {
        const { done, issues } = sprint.totals;
        const left = sprint.endDate ? daysBetween(today, sprint.endDate) : null;
        return (
          <li key={sprint.id} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                <Link to={`/sprints/${sprint.id}`} className="font-medium hover:underline">
                  {sprint.name}
                </Link>{' '}
                <span className="text-ink-3">{projects?.find((p) => p.id === sprint.projectId)?.name}</span>
              </span>
              <span
                className={`shrink-0 text-xs ${left !== null && left < 0 ? 'text-danger' : 'text-ink-3'}`}
              >
                {left === null
                  ? ''
                  : left < 0
                    ? `${plural(-left, 'day')} over`
                    : left === 0
                      ? 'Ends today'
                      : `${plural(left, 'day')} left`}
              </span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <Progress value={done} max={issues} label={`${sprint.name} done`} className="flex-1" />
              <span className="tnum shrink-0 text-xs text-ink-2">
                {done} of {issues} done ({percent(done, issues)}%)
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function TeamWork() {
  const { data, error, refetch } = useTeamDashboard(true);
  if (error && !data) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Loading />;
  const { totals } = data;
  const people = data.workload.filter((row) => row.memberId !== null || row.open > 0);
  return (
    <div className="flex flex-col gap-5">
      <Figures
        items={[
          { label: 'Projects', value: totals.projects, to: '/projects' },
          { label: 'Issues', value: totals.issues, to: '/reports' },
          { label: 'Open', value: totals.open },
          { label: 'In progress', value: totals.inProgress },
          { label: 'Completed', value: totals.completed },
          { label: 'Overdue', value: totals.overdue, tone: totals.overdue ? 'danger' : undefined },
        ]}
      />
      <Columns
        main={
          <>
            <Panel title="Active sprints">
              {data.activeSprints.length ? (
                <SprintLines sprints={data.activeSprints} />
              ) : (
                <EmptyState
                  compact
                  title="No sprint is running"
                  action={
                    <Button asChild>
                      <Link to="/backlog">Plan a sprint</Link>
                    </Button>
                  }
                />
              )}
            </Panel>
            <Panel title="Open issues per person" actions={<More to="/team">Team</More>}>
              <BarList
                labelClassName="w-36"
                valueClassName="w-28"
                rows={people.map((row) => ({
                  key: row.memberId ?? 'none',
                  value: row.open,
                  label: (
                    <>
                      <MemberAvatar id={row.memberId} tip={false} />
                      <span className="truncate">
                        <MemberName id={row.memberId} />
                      </span>
                    </>
                  ),
                  shown: (
                    <>
                      {row.open}
                      <span className="inline-block w-20 text-xs text-ink-3">
                        {row.estimateMinutes ? `${formatDuration(row.estimateMinutes)} est.` : ''}
                      </span>
                    </>
                  ),
                }))}
              />
            </Panel>
            <Panel title="Recent activity" actions={<More to="/activity">All</More>}>
              <ActivityList events={data.recentActivity} compact className="px-4 py-2" />
            </Panel>
          </>
        }
        side={
          <>
            <Panel title="Late or due soon" actions={<More to="/calendar">Calendar</More>}>
              {data.upcoming.length ? (
                <IssueLines issues={data.upcoming} assignee />
              ) : (
                <EmptyState compact title="No deadlines ahead" />
              )}
            </Panel>
            <Panel title="Issues by status">
              <StatusBreakdown counts={data.byStatus} />
            </Panel>
            <Panel title="Open issues by priority">
              <PriorityBreakdown counts={data.byPriority} />
            </Panel>
          </>
        }
      />
    </div>
  );
}

/** What a new workspace shows until there is something to summarise. */
function FirstProject() {
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  return (
    <Panel>
      <EmptyState
        title="Start with a project"
        action={
          <Button variant="primary" onClick={() => setCreating(true)}>
            New project
          </Button>
        }
      >
        A project holds the issues, board and sprints for one piece of work. Once it exists, this page shows
        what you and your team have on the table.
      </EmptyState>
      {creating && (
        <ProjectDialog
          onClose={() => setCreating(false)}
          onSaved={(project) => void navigate(`/projects/${project.key}`)}
        />
      )}
    </Panel>
  );
}

export function Component() {
  const [params, setParams] = useSearchParams();
  const [logging, setLogging] = useState(false);
  const { data: projects } = useProjects();
  const team = params.get('view') === 'team';
  if (projects?.length === 0)
    return (
      <Page title="Dashboard">
        <FirstProject />
      </Page>
    );
  return (
    <Page title="Dashboard" actions={<Button onClick={() => setLogging(true)}>Log time</Button>}>
      {logging && <WorklogDialog onClose={() => setLogging(false)} />}
      <Tabs
        value={team ? 'team' : 'mine'}
        onValueChange={(view) => setParams(view === 'team' ? { view } : {}, { replace: true })}
      >
        <TabsList className="mb-5">
          <TabsTrigger value="mine">My work</TabsTrigger>
          <TabsTrigger value="team">Team</TabsTrigger>
        </TabsList>
        <TabsContent value="mine">
          <MyWork />
        </TabsContent>
        <TabsContent value="team">
          <TeamWork />
        </TabsContent>
      </Tabs>
    </Page>
  );
}
