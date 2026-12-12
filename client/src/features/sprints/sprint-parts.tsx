import { SPRINT_STATUS_LABELS, type SprintStatus, type SprintView } from '@worknest/shared';
import { Ellipsis, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Tip,
} from '@/components/ui/menu';
import { Badge, type Tone } from '@/components/ui/surface';
import { formatDay } from '@/lib/format';
import { useDeleteSprint, useMayManageSprints } from './api';
import { CompleteSprintDialog, SprintDialog, StartSprintDialog } from './sprint-dialogs';

const TONES: Record<SprintStatus, Tone> = { PLANNED: 'neutral', ACTIVE: 'accent', COMPLETED: 'ok' };
export const SprintBadge = ({ status }: { status: SprintStatus }) => (
  <Badge tone={TONES[status]}>{SPRINT_STATUS_LABELS[status]}</Badge>
);

export const sprintDates = (sprint: Pick<SprintView, 'startDate' | 'endDate'>) =>
  sprint.startDate && sprint.endDate
    ? `${formatDay(sprint.startDate)} to ${formatDay(sprint.endDate)}`
    : 'No dates yet';

/** Start or complete, plus edit and delete, for people who may manage sprints. */
export function SprintActions({
  sprint,
  busy = false,
  disabled = false,
  onDeleted,
}: {
  sprint: SprintView;
  /** Another sprint of the project is running. */
  busy?: boolean;
  disabled?: boolean;
  onDeleted?: () => void;
}) {
  const mayManage = useMayManageSprints();
  const remove = useDeleteSprint();
  const [dialog, setDialog] = useState<'edit' | 'start' | 'complete' | 'delete' | null>(null);
  const close = () => setDialog(null);
  if (!mayManage || disabled || sprint.status === 'COMPLETED') return null;
  const blocked = busy
    ? 'Complete the active sprint first'
    : sprint.totals.issues === 0
      ? 'Add issues to the sprint first'
      : null;
  return (
    <>
      {sprint.status === 'ACTIVE' ? (
        <Button size="sm" onClick={() => setDialog('complete')}>
          Complete sprint
        </Button>
      ) : (
        <Tip content={blocked}>
          {/* Disabled buttons get no pointer events, so the hint sits on a wrapper. */}
          <span>
            <Button size="sm" disabled={blocked !== null} onClick={() => setDialog('start')}>
              Start sprint
            </Button>
          </span>
        </Tip>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${sprint.name}`}>
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog('edit')}>
            <Pencil /> Edit sprint…
          </DropdownMenuItem>
          {sprint.status === 'PLANNED' && (
            <DropdownMenuItem danger onSelect={() => setDialog('delete')}>
              <Trash2 /> Delete…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === 'edit' && <SprintDialog projectId={sprint.projectId} sprint={sprint} onClose={close} />}
      {dialog === 'start' && <StartSprintDialog sprint={sprint} onClose={close} />}
      {dialog === 'complete' && <CompleteSprintDialog sprint={sprint} onClose={close} />}
      <ConfirmDialog
        open={dialog === 'delete'}
        onOpenChange={close}
        title={`Delete ${sprint.name}?`}
        description="Its issues return to the backlog. They are not deleted."
        action="Delete sprint"
        onConfirm={() => remove.mutateAsync(sprint.id).then(() => onDeleted?.())}
      />
    </>
  );
}
