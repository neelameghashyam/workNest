import { FolderKanban, Plus } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { Link } from 'react-router';
import { Page } from '@/app/page';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { formatDay } from '@/lib/format';
import { isOpen, useProjects } from './api';
import { ProjectDialog } from './project-dialog';
import { ProjectActions, ProjectProgress, ProjectStatusBadge } from './project-parts';

export function Component() {
  const { data, error, refetch } = useProjects();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const showArchived = params.get('archived') === '1';
  const creating = params.get('new') === '1';
  const setParam = (name: string, on: boolean) =>
    setParams(
      (p) => {
        if (on) p.set(name, '1');
        else p.delete(name);
        return p;
      },
      { replace: true },
    );
  const archived = data?.filter((p) => !isOpen(p)).length ?? 0;
  const projects = data?.filter((p) => showArchived || isOpen(p));
  const newProject = (
    <Button variant="primary" onClick={() => setParam('new', true)}>
      <Plus /> New project
    </Button>
  );
  return (
    <Page
      title="Projects"
      actions={
        <>
          {archived > 0 && (
            <label className="mr-2 flex items-center gap-2 text-sm text-ink-2">
              <Switch checked={showArchived} onCheckedChange={(on) => setParam('archived', on)} />
              Show archived
            </label>
          )}
          {newProject}
        </>
      }
    >
      {creating && (
        <ProjectDialog
          onClose={() => setParam('new', false)}
          onSaved={(project) => void navigate(`/projects/${project.key}`)}
        />
      )}
      <Panel>
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !projects ? (
          <SkeletonRows />
        ) : projects.length === 0 ? (
          <EmptyState icon={FolderKanban} title="Start with a project" action={newProject}>
            A project holds its own issues, board, backlog and sprints.
          </EmptyState>
        ) : (
          <Table className="min-w-170">
            <thead>
              <tr>
                <Th>Project</Th>
                <Th>Status</Th>
                <Th>Lead</Th>
                <Th className="w-64">Progress</Th>
                <Th className="text-right">Overdue</Th>
                <Th>Ends</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {projects.map((project) => (
                <Tr key={project.id}>
                  <Td className="h-12">
                    <Link to={`/projects/${project.key}`} className="font-medium hover:underline">
                      {project.name}
                    </Link>
                    <span className="ml-2 font-mono text-xs text-ink-3">{project.key}</span>
                  </Td>
                  <Td>
                    <ProjectStatusBadge status={project.status} />
                  </Td>
                  <Td>
                    <span className="flex items-center gap-2">
                      <MemberAvatar id={project.leadId} tip={false} /> <MemberName id={project.leadId} />
                    </span>
                  </Td>
                  <Td>
                    <ProjectProgress project={project} />
                  </Td>
                  <Td
                    className={`tnum text-right ${project.stats.overdue ? 'font-medium text-danger' : 'text-ink-3'}`}
                  >
                    {project.stats.overdue}
                  </Td>
                  <Td className="tnum whitespace-nowrap text-ink-2">{formatDay(project.endDate) || '–'}</Td>
                  <Td className="w-12 text-right">
                    <ProjectActions project={project} />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
    </Page>
  );
}
