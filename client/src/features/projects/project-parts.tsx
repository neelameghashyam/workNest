import {
  canArchiveProject,
  PROJECT_STATUS_LABELS,
  type ProjectStatus,
  type ProjectView,
} from '@worknest/shared';
import { Archive, ArchiveRestore, Ellipsis, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { Badge, Progress, type Tone } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { percent } from '@/lib/format';
import { isOpen, useUpdateProject } from './api';
import { ProjectDialog } from './project-dialog';

const TONES: Record<ProjectStatus, Tone> = {
  PLANNED: 'neutral',
  ACTIVE: 'accent',
  ON_HOLD: 'warn',
  COMPLETED: 'ok',
  ARCHIVED: 'neutral',
};
export const ProjectStatusBadge = ({ status }: { status: ProjectStatus }) => (
  <Badge tone={TONES[status]}>{PROJECT_STATUS_LABELS[status]}</Badge>
);

export function ProjectProgress({ project }: { project: ProjectView }) {
  const { done, total } = project.stats;
  if (!total) return <span className="text-ink-3">No issues</span>;
  return (
    <span className="flex items-center gap-3">
      <Progress value={done} max={total} label={`${project.name} done`} className="min-w-16 flex-1" />
      <span className="tnum w-20 text-right text-xs text-ink-3">
        {done}/{total} · {percent(done, total)}%
      </span>
    </span>
  );
}

export function ProjectActions({ project }: { project: ProjectView }) {
  const { member } = useSession();
  const update = useUpdateProject();
  const [dialog, setDialog] = useState<'edit' | 'archive' | null>(null);
  const open = isOpen(project);
  const mayArchive = canArchiveProject(member, project);
  const setStatus = (status: ProjectStatus) =>
    update.mutateAsync({ id: project.id, version: project.version, status });
  if (!open && !mayArchive) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Actions for ${project.name}`}>
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {open && (
            <DropdownMenuItem onSelect={() => setDialog('edit')}>
              <Pencil /> Edit project…
            </DropdownMenuItem>
          )}
          {mayArchive &&
            (open ? (
              <DropdownMenuItem onSelect={() => setDialog('archive')}>
                <Archive /> Archive…
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => void setStatus('ACTIVE').catch(() => undefined)}>
                <ArchiveRestore /> Restore
              </DropdownMenuItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === 'edit' && <ProjectDialog project={project} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog === 'archive'}
        onOpenChange={() => setDialog(null)}
        title={`Archive ${project.name}?`}
        description="The project and its issues become read-only and leave the lists. Nothing is deleted, and it can be restored at any time."
        action="Archive"
        tone="primary"
        onConfirm={() => setStatus('ARCHIVED')}
      />
    </>
  );
}
