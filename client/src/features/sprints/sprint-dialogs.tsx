import { addDays, type RichTextDoc, type SprintView } from '@worknest/shared';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useToday } from '@/components/common/due-date';
import { RichTextEditor } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Notice } from '@/components/ui/surface';
import { errorMessage } from '@/lib/api';
import { plural } from '@/lib/format';
import { isDeferred } from '@/lib/query';
import { useCompleteSprint, useSaveSprint, useSprints, useStartSprint } from './api';

/** Two weeks, counting the first day. */
const LENGTH = 13;

const Failure = ({ error }: { error: Error | null }) =>
  error && !isDeferred(error) ? <Notice tone="danger">{errorMessage(error)}</Notice> : null;

/** "Sprint 4" is followed by "Sprint 5". */
export function nextSprintName(sprints: Pick<SprintView, 'name'>[]): string {
  const numbers = sprints.map((s) => Number(/(\d+)\s*$/.exec(s.name)?.[1] ?? 0));
  return `Sprint ${Math.max(sprints.length, ...numbers) + 1}`;
}

export function SprintDialog({
  projectId,
  sprint,
  onClose,
}: {
  projectId: string;
  sprint?: SprintView;
  onClose: () => void;
}) {
  const { data: sprints = [] } = useSprints(projectId);
  const save = useSaveSprint();
  const [name, setName] = useState(sprint?.name ?? nextSprintName(sprints));
  const [goal, setGoal] = useState<RichTextDoc | null>(sprint?.goal ?? null);
  const [startDate, setStart] = useState(sprint?.startDate ?? null);
  const [endDate, setEnd] = useState(sprint?.endDate ?? null);
  const active = sprint?.status === 'ACTIVE';
  const dateError = startDate && endDate && startDate > endDate ? 'Must be after the start' : undefined;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || dateError) return;
    save.mutate(
      {
        ...(sprint ? { id: sprint.id, version: sprint.version } : {}),
        projectId,
        name,
        goal,
        startDate,
        endDate,
      },
      { onSuccess: onClose, onError: (error) => isDeferred(error) && onClose() },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={sprint ? `Edit ${sprint.name}` : 'New sprint'}
        className="max-w-xl"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogBody className="flex flex-col gap-4">
            <Failure error={save.error} />
            <Field label="Name" error={name.trim() ? undefined : 'Required'}>
              {(props) => (
                <Input
                  {...props}
                  autoFocus
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Start" optional={!active}>
                {(props) => (
                  <DatePicker
                    {...props}
                    required={active}
                    value={startDate}
                    onChange={(day) => {
                      setStart(day);
                      if (day && !endDate) setEnd(addDays(day, LENGTH));
                    }}
                  />
                )}
              </Field>
              <Field label="End" optional={!active} error={dateError}>
                {(props) => (
                  <DatePicker
                    {...props}
                    required={active}
                    min={startDate ?? undefined}
                    value={endDate}
                    onChange={setEnd}
                  />
                )}
              </Field>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                Goal <span className="ml-1 font-normal text-ink-3">Optional</span>
              </span>
              <RichTextEditor
                compact
                value={sprint?.goal ?? null}
                onChange={setGoal}
                label="Goal"
                placeholder="What should be true when this sprint ends?"
                owner={{ projectId }}
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={save.isPending}>
              {sprint ? 'Save' : 'Create sprint'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function StartSprintDialog({ sprint, onClose }: { sprint: SprintView; onClose: () => void }) {
  const today = useToday();
  const start = useStartSprint();
  const [startDate, setStart] = useState(sprint.startDate ?? today);
  const [endDate, setEnd] = useState(sprint.endDate ?? addDays(sprint.startDate ?? today, LENGTH));
  const valid = startDate <= endDate;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    start.mutate(
      { id: sprint.id, startDate, endDate },
      {
        onSuccess: () => {
          toast.success(`${sprint.name} started`);
          onClose();
        },
        onError: (error) => isDeferred(error) && onClose(),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={`Start ${sprint.name}`}
        description={`${plural(sprint.totals.issues, 'issue')} with ${sprint.totals.points} story points. Everyone on the team is notified.`}
      >
        <form noValidate onSubmit={submit}>
          <DialogBody className="grid grid-cols-2 gap-4">
            <div className="col-span-2 empty:hidden">
              <Failure error={start.error} />
            </div>
            <Field label="Start">
              {(props) => (
                <DatePicker {...props} required value={startDate} onChange={(d) => setStart(d ?? today)} />
              )}
            </Field>
            <Field label="End" error={valid ? undefined : 'Must be after the start'}>
              {(props) => (
                <DatePicker
                  {...props}
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(d) => setEnd(d ?? endDate)}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={start.isPending}>
              Start sprint
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CompleteSprintDialog({ sprint, onClose }: { sprint: SprintView; onClose: () => void }) {
  const { data: sprints = [] } = useSprints(sprint.projectId);
  const complete = useCompleteSprint();
  const planned = sprints.filter((s) => s.status === 'PLANNED');
  const [choice, setChoice] = useState<string | null>(null);
  // The next sprint is the usual place for what is left.
  const target = choice ?? planned[0]?.id ?? 'backlog';
  const { issues, done } = sprint.totals;
  const left = issues - done;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    complete.mutate(
      { id: sprint.id, moveUnfinishedTo: target === 'backlog' ? null : target },
      {
        onSuccess: () => {
          toast.success(`${sprint.name} completed`);
          onClose();
        },
        onError: (error) => isDeferred(error) && onClose(),
      },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={`Complete ${sprint.name}`}>
        <form noValidate onSubmit={submit}>
          <DialogBody className="flex flex-col gap-4 text-sm">
            <Failure error={complete.error} />
            <p>
              {done} of {plural(issues, 'issue')} {done === 1 ? 'is' : 'are'} done.{' '}
              {left > 0 ? `${plural(left, 'unfinished issue')} will move on.` : 'Nothing is left over.'} The
              results and the burndown are kept as they are now.
            </p>
            {left > 0 && (
              <Field label="Move unfinished issues to">
                {(props) => (
                  <Select
                    {...props}
                    value={target}
                    onChange={setChoice}
                    options={[
                      ...planned.map((s) => ({ value: s.id, label: s.name })),
                      { value: 'backlog', label: 'Backlog' },
                    ]}
                  />
                )}
              </Field>
            )}
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={complete.isPending}>
              Complete sprint
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
