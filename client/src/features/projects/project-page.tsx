import { Plus } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { NotFound } from '@/app/errors';
import { Page } from '@/app/page';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { ReadOnlyRichText } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import {
  Badge,
  EmptyState,
  ErrorState,
  Notice,
  Panel,
  Progress,
  SkeletonRows,
} from '@/components/ui/surface';
import { ActivityList } from '@/features/activity/activity-list';
import { useProjectActivity } from '@/features/activity/api';
import { useOpenCreateIssue } from '@/features/issues/create-issue';
import { IssueBrowser } from '@/features/issues/issue-browser';
import { useSprints } from '@/features/sprints/api';
import { formatDay } from '@/lib/format';
import { useStoredState } from '@/lib/use-stored-state';
import { isOpen, useProject } from './api';
import { EpicsPanel } from './epics-panel';
import { ProjectActions, ProjectStatusBadge } from './project-parts';

const Fact = ({ label, className, children }: { label: string; className?: string; children: ReactNode }) => (
  <div className={className}>
    <dt className="text-xs text-ink-3">{label}</dt>
    <dd className="mt-0.5 text-sm">{children}</dd>
  </div>
);

function History({ projectId }: { projectId: string }) {
  const { data, error, refetch } = useProjectActivity(projectId);
  return (
    <Panel title="Recent activity" bodyClassName="px-4 py-2">
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <ActivityList compact events={data} />
      ) : (
        <SkeletonRows rows={4} className="px-0" />
      )}
    </Panel>
  );
}

export function Component() {
  const key = useParams().key!;
  const { data: project, error, refetch, isPending } = useProject(key);
  const { data: sprints } = useSprints(project?.id);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const createIssue = useOpenCreateIssue();
  const [, remember] = useStoredState<string | null>('project', null);
  const known = project?.key;
  useEffect(() => {
    if (known) remember(known);
  }, [known, remember]);

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (isPending) return <SkeletonRows rows={6} className="p-6" />;
  if (!project) return <NotFound what="project" />;
  const open = isOpen(project);
  const sprint = sprints?.find((s) => s.id === project.activeSprintId);
  const { stats } = project;
  return (
    <Page
      title={project.name}
      crumbs={[{ label: 'Projects', to: '/projects' }]}
      heading={
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl">{project.name}</h1>
          <span className="font-mono text-sm text-ink-3">{project.key}</span>
          <ProjectStatusBadge status={project.status} />
        </div>
      }
      actions={
        <>
          <Button asChild>
            <Link to={`/boards?project=${project.key}`}>Board</Link>
          </Button>
          <Button asChild>
            <Link to={`/backlog?project=${project.key}`}>Backlog</Link>
          </Button>
          {open && (
            <Button variant="primary" onClick={() => createIssue({ projectId: project.id })}>
              <Plus /> New issue
            </Button>
          )}
          <ProjectActions project={project} />
        </>
      }
    >
      {!open && <Notice>This project is archived and read-only. Restore it to make changes.</Notice>}
      <Tabs
        value={params.get('tab') === 'issues' ? 'issues' : 'overview'}
        onValueChange={(tab) => void navigate(tab === 'issues' ? '?tab=issues' : '?')}
      >
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="issues">
            Issues <span className="tnum text-ink-3">{stats.total}</span>
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="grid gap-5 pt-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="flex min-w-0 flex-col gap-5">
            <Panel title="About" bodyClassName="p-4">
              <ReadOnlyRichText
                doc={project.description}
                empty={<p className="text-sm text-ink-3">No description yet.</p>}
              />
            </Panel>
            <EpicsPanel projectId={project.id} />
            <History projectId={project.id} />
          </div>
          <div className="flex flex-col gap-5">
            <Panel title="Progress" bodyClassName="p-4">
              <Progress value={stats.done} max={stats.total} label="Issues done" />
              <dl className="mt-4 grid grid-cols-2 gap-4">
                <Fact label="Done">
                  {stats.done} of {stats.total}
                </Fact>
                <Fact label="In progress">{stats.inProgress}</Fact>
                <Fact label="Overdue">
                  <span className={stats.overdue ? 'font-medium text-danger' : ''}>{stats.overdue}</span>
                </Fact>
                <Fact label="Active sprint">
                  {sprint ? (
                    <Link to={`/sprints/${sprint.id}`} className="text-accent-ink hover:underline">
                      {sprint.name}
                    </Link>
                  ) : (
                    'None'
                  )}
                </Fact>
              </dl>
            </Panel>
            <Panel title="Details" bodyClassName="p-4">
              <dl className="grid grid-cols-2 gap-4">
                <Fact label="Lead" className="col-span-2">
                  <span className="flex items-center gap-2">
                    <MemberAvatar id={project.leadId} tip={false} /> <MemberName id={project.leadId} />
                  </span>
                </Fact>
                <Fact label="Starts">{formatDay(project.startDate) || 'Not set'}</Fact>
                <Fact label="Ends">{formatDay(project.endDate) || 'Not set'}</Fact>
                <Fact label="Components" className="col-span-2">
                  {project.components.length ? (
                    <span className="flex flex-wrap gap-1">
                      {project.components.map((c) => (
                        <Badge key={c}>{c}</Badge>
                      ))}
                    </span>
                  ) : (
                    'None'
                  )}
                </Fact>
              </dl>
            </Panel>
          </div>
        </TabsContent>
        <TabsContent value="issues" className="pt-4">
          <IssueBrowser
            scope={{ projectId: project.id }}
            empty={
              <EmptyState
                title="No issues yet"
                action={
                  open && (
                    <Button variant="primary" onClick={() => createIssue({ projectId: project.id })}>
                      <Plus /> New issue
                    </Button>
                  )
                }
              >
                Write down the first piece of work for this project.
              </EmptyState>
            }
          />
        </TabsContent>
      </Tabs>
    </Page>
  );
}
