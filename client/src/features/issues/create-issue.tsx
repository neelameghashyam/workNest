import { zodResolver } from '@hookform/resolvers/zod';
import { createIssueSchema, type CreateIssueInput, type RichTextDoc } from '@worknest/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { RichTextEditor } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Notice } from '@/components/ui/surface';
import { useConfig } from '@/features/auth/session';
import { isOpen, useCurrentProject } from '@/features/projects/api';
import { errorMessage } from '@/lib/api';
import { useCreateIssue } from './api';
import {
  AssigneeSelect,
  EstimateInput,
  LabelsSelect,
  ParentSelect,
  PointsInput,
  PrioritySelect,
  SprintSelect,
  StatusSelect,
  TypeSelect,
} from './fields';
import { useIssueHref } from './issue-link';

type Defaults = Partial<CreateIssueInput>;
const OpenContext = createContext<(defaults?: Defaults) => void>(() => undefined);
export const useOpenCreateIssue = () => useContext(OpenContext);

function CreateIssueForm({
  defaults,
  problem,
  onSave,
  onClose,
}: {
  defaults: Defaults;
  /** Why the issue in `defaults` could not be saved before. */
  problem: string | undefined;
  onSave: (input: CreateIssueInput) => void;
  onClose: () => void;
}) {
  const { projects = [], project: current } = useCurrentProject();
  const { enabledTypes } = useConfig();
  const [another, setAnother] = useState(false);
  // A new number gives the next issue an empty editor.
  const [round, setRound] = useState(0);
  const open = projects.filter(isOpen);
  const form = useForm<CreateIssueInput, unknown, z.output<typeof createIssueSchema>>({
    resolver: zodResolver(createIssueSchema),
    defaultValues: {
      projectId: (current && isOpen(current) ? current.id : open[0]?.id) ?? '',
      type: enabledTypes.includes('TASK')
        ? 'TASK'
        : (enabledTypes.find((t) => t !== 'SUBTASK') ?? enabledTypes[0]!),
      title: '',
      description: null,
      status: defaults.sprintId ? 'TO_DO' : 'BACKLOG',
      priority: 'NONE',
      assigneeId: null,
      sprintId: null,
      parentId: null,
      labels: [],
      dueDate: null,
      estimateMinutes: null,
      storyPoints: null,
      attachmentIds: [],
      ...defaults,
    },
  });
  const v = form.watch();
  const set = <K extends keyof CreateIssueInput>(field: K, value: CreateIssueInput[K]) =>
    form.setValue(field, value as never, { shouldDirty: true, shouldValidate: form.formState.isSubmitted });
  const plannable = v.type !== 'EPIC' && v.type !== 'SUBTASK';
  const errors = form.formState.errors;

  const submit = form.handleSubmit((input) => {
    if (input.type === 'SUBTASK' && !input.parentId)
      return form.setError('parentId', { message: 'A subtask needs a parent issue' });
    onSave({ ...input, sprintId: plannable ? (input.sprintId ?? null) : null });
    if (!another) return onClose();
    form.reset({ ...form.getValues(), title: '', description: null, attachmentIds: [] });
    setRound((n) => n + 1);
    form.setFocus('title');
  });

  return (
    <form
      noValidate
      onSubmit={(e) => void submit(e)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit();
      }}
      className="flex min-h-0 flex-col"
    >
      <DialogBody className="flex flex-col gap-4">
        {problem && round === 0 && <Notice tone="danger">This issue was not saved. {problem}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Project" error={errors.projectId?.message}>
            {(props) => (
              <Select
                {...props}
                value={v.projectId || null}
                options={open.map((p) => ({ value: p.id, label: p.name, hint: p.key }))}
                onChange={(projectId) => {
                  set('projectId', projectId);
                  set('sprintId', null);
                  set('parentId', null);
                  set('components', []);
                }}
              />
            )}
          </Field>
          <Field label="Type">
            {(props) => (
              <TypeSelect
                {...props}
                value={v.type}
                onChange={(type) => {
                  set('type', type);
                  set('parentId', null);
                }}
              />
            )}
          </Field>
        </div>
        <Field label="Title" error={errors.title?.message}>
          {(props) => <Input {...props} autoFocus maxLength={200} {...form.register('title')} />}
        </Field>
        {v.type === 'SUBTASK' && (
          <Field label="Parent issue" error={errors.parentId?.message}>
            {(props) => (
              <ParentSelect
                {...props}
                projectId={v.projectId}
                type="SUBTASK"
                value={v.parentId ?? null}
                onChange={(id) => set('parentId', id)}
              />
            )}
          </Field>
        )}
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">
            Description <span className="ml-1 font-normal text-ink-3">Optional</span>
          </span>
          <RichTextEditor
            key={round}
            value={round === 0 ? ((defaults.description as RichTextDoc | null | undefined) ?? null) : null}
            onChange={(doc) => set('description', doc)}
            label="Description"
            owner={{ projectId: v.projectId }}
            onUpload={(file) => set('attachmentIds', [...(form.getValues('attachmentIds') ?? []), file.id])}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Status">
            {(props) => (
              <StatusSelect
                {...props}
                anyStatus
                value={v.status ?? 'BACKLOG'}
                onChange={(s) => set('status', s)}
              />
            )}
          </Field>
          <Field label="Assignee">
            {(props) => (
              <AssigneeSelect
                {...props}
                value={v.assigneeId ?? null}
                onChange={(id) => set('assigneeId', id)}
              />
            )}
          </Field>
          <Field label="Priority">
            {(props) => (
              <PrioritySelect {...props} value={v.priority ?? 'NONE'} onChange={(p) => set('priority', p)} />
            )}
          </Field>
          {plannable && (
            <Field label="Sprint">
              {(props) => (
                <SprintSelect
                  {...props}
                  projectId={v.projectId}
                  value={v.sprintId ?? null}
                  onChange={(id) => {
                    set('sprintId', id);
                    if (id && v.status === 'BACKLOG') set('status', 'TO_DO');
                  }}
                />
              )}
            </Field>
          )}
          {plannable && (
            <Field label="Parent epic">
              {(props) => (
                <ParentSelect
                  {...props}
                  projectId={v.projectId}
                  type={v.type}
                  value={v.parentId ?? null}
                  onChange={(id) => set('parentId', id)}
                />
              )}
            </Field>
          )}
          <Field label="Due date" error={errors.dueDate?.message}>
            {(props) => (
              <DatePicker {...props} value={v.dueDate ?? null} onChange={(d) => set('dueDate', d)} />
            )}
          </Field>
          <Field label="Labels">
            {(props) => <LabelsSelect {...props} value={v.labels ?? []} onChange={(l) => set('labels', l)} />}
          </Field>
          <Boxed label="Story points">
            <PointsInput value={v.storyPoints ?? null} onChange={(p) => set('storyPoints', p)} />
          </Boxed>
          <Boxed label="Estimate">
            <EstimateInput value={v.estimateMinutes ?? null} onChange={(m) => set('estimateMinutes', m)} />
          </Boxed>
        </div>
      </DialogBody>
      <DialogFooter>
        <label className="mr-auto flex items-center gap-2 text-sm text-ink-2">
          <Checkbox checked={another} onCheckedChange={(checked) => setAnother(checked === true)} />
          Create another
        </label>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="primary">
          Create issue
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Inline inputs carry their own accessible name, so this caption is only visual. */
const Boxed = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-w-0 flex-col gap-1.5">
    <span aria-hidden className="text-sm font-medium">
      {label}
    </span>
    <div className="[&>input]:h-8 [&>input]:border-line-strong [&>input]:bg-surface [&>input]:px-2.5">
      {children}
    </div>
  </div>
);

export function CreateIssueProvider({ children }: { children: ReactNode }) {
  const [form, setForm] = useState<{ defaults: Defaults; problem?: string } | null>(null);
  const create = useCreateIssue(true);
  const navigate = useNavigate();
  const href = useIssueHref();
  const { projects } = useCurrentProject();
  const none = projects !== undefined && !projects.some(isOpen);
  const open = useCallback((defaults: Defaults = {}) => setForm({ defaults }), []);
  const value = useMemo(() => open, [open]);
  const close = () => setForm(null);
  const busy = useRef(false);
  useEffect(() => {
    busy.current = form !== null;
  }, [form]);
  /** The form closes right away. If saving fails, it comes back with everything that was in it. */
  const save = (input: CreateIssueInput) => {
    const id = toast.loading(`Saving "${input.title}"`);
    create.mutateAsync(input).then(
      (issue) =>
        toast.success(`${issue.key} created`, {
          id,
          action: { label: 'Open', onClick: () => void navigate(href(issue.key)) },
        }),
      (error: unknown) => {
        const failed = { defaults: input, problem: errorMessage(error) };
        if (!busy.current) {
          toast.dismiss(id);
          return setForm(failed);
        }
        // Another issue may be half written by now. That one must not be replaced.
        toast.error(`"${input.title}" was not saved`, {
          id,
          duration: Infinity,
          description: failed.problem,
          action: { label: 'Open again', onClick: () => setForm(failed) },
        });
      },
    );
  };
  return (
    <OpenContext value={value}>
      {children}
      <Dialog open={form !== null} onOpenChange={(next) => !next && close()}>
        <DialogContent
          title="New issue"
          className="max-w-3xl"
          // A stray click outside must not throw away a half-written issue.
          onInteractOutside={(e) => e.preventDefault()}
        >
          {none ? (
            <>
              <DialogBody className="text-sm">Issues belong to a project. Create a project first.</DialogBody>
              <DialogFooter>
                <Button
                  variant="primary"
                  onClick={() => {
                    close();
                    void navigate('/projects?new=1');
                  }}
                >
                  New project
                </Button>
              </DialogFooter>
            </>
          ) : (
            form &&
            projects && (
              <CreateIssueForm
                defaults={form.defaults}
                problem={form.problem}
                onSave={save}
                onClose={close}
              />
            )
          )}
        </DialogContent>
      </Dialog>
    </OpenContext>
  );
}
