import { Plus, Repeat } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Page } from '@/app/page';
import { VelocityChart } from '@/components/charts/velocity-chart';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Panel, Progress, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { isOpen, useCurrentProject } from '@/features/projects/api';
import { NoProject } from '@/features/projects/no-project';
import { useMayManageSprints, useSprints } from './api';
import { SprintDialog } from './sprint-dialogs';
import { SprintActions, SprintBadge, sprintDates } from './sprint-parts';

export function Component() {
  const { project, isPending, error: projectError, refetch: retryProjects } = useCurrentProject();
  const { data: sprints, error, refetch } = useSprints(project?.id);
  const mayManage = useMayManageSprints();
  const [creating, setCreating] = useState(false);
  if (!project)
    return (
      <NoProject
        title="Sprints"
        loading={isPending}
        error={projectError}
        onRetry={() => void retryProjects()}
      />
    );
  const mayCreate = mayManage && isOpen(project);
  const create = mayCreate && (
    <Button variant="primary" onClick={() => setCreating(true)}>
      <Plus /> New sprint
    </Button>
  );
  const running = sprints?.some((s) => s.status === 'ACTIVE');
  const velocity = (sprints ?? [])
    .filter((s) => s.result && s.completedAt)
    .sort((a, b) => a.completedAt!.localeCompare(b.completedAt!))
    .slice(-8)
    .map((s) => ({ sprintId: s.id, name: s.name, completedAt: s.completedAt!, ...s.result! }));
  return (
    <Page title="Sprints" crumbs={[{ label: project.name, to: `/projects/${project.key}` }]} actions={create}>
      {creating && <SprintDialog projectId={project.id} onClose={() => setCreating(false)} />}
      <Panel>
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !sprints ? (
          <SkeletonRows />
        ) : sprints.length === 0 ? (
          <EmptyState icon={Repeat} title="No sprints yet" action={create}>
            A sprint is a fixed period, often two weeks, in which the team finishes a chosen set of issues.
          </EmptyState>
        ) : (
          <Table className="min-w-190">
            <thead>
              <tr>
                <Th>Sprint</Th>
                <Th>Status</Th>
                <Th>Dates</Th>
                <Th className="w-56">Issues done</Th>
                <Th className="text-right">Points</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {sprints.map((sprint) => (
                <Tr key={sprint.id}>
                  <Td>
                    <Link to={`/sprints/${sprint.id}`} className="font-medium hover:underline">
                      {sprint.name}
                    </Link>
                  </Td>
                  <Td>
                    <SprintBadge status={sprint.status} />
                  </Td>
                  <Td className="whitespace-nowrap text-ink-2">{sprintDates(sprint)}</Td>
                  <Td>
                    <span className="flex items-center gap-3">
                      <Progress
                        value={sprint.totals.done}
                        max={sprint.totals.issues}
                        label={`${sprint.name} done`}
                        className="flex-1"
                      />
                      <span className="tnum w-12 text-right text-xs text-ink-3">
                        {sprint.totals.done}/{sprint.totals.issues}
                      </span>
                    </span>
                  </Td>
                  <Td className="tnum text-right">
                    {sprint.totals.donePoints}/{sprint.totals.points}
                  </Td>
                  <Td>
                    <span className="flex items-center justify-end gap-1">
                      <SprintActions
                        sprint={sprint}
                        disabled={!isOpen(project)}
                        busy={Boolean(running) && sprint.status !== 'ACTIVE'}
                      />
                    </span>
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      {sprints && sprints.length > 0 && <VelocityChart data={velocity} />}
    </Page>
  );
}
