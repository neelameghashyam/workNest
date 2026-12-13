import { zodResolver } from '@hookform/resolvers/zod';
import {
  createProjectSchema,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUSES,
  type CreateProjectInput,
  type ProjectView,
} from '@worknest/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { RichTextEditor } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Notice } from '@/components/ui/surface';
import { TagInput } from '@/components/ui/tag-input';
import { useSession } from '@/features/auth/session';
import { useAssigneeOptions } from '@/features/issues/fields';
import { ApiError, errorMessage } from '@/lib/api';
import { isDeferred } from '@/lib/query';
import { useCreateProject, useUpdateProject } from './api';

/** "Customer portal" → CP, "Website" → WEBS. */
export function suggestKey(name: string): string {
  const words = name.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  const key = words.length > 1 ? words.map((w) => w[0]).join('') : (words[0] ?? '').slice(0, 4);
  return key.replace(/^[0-9]+/, '').slice(0, 5);
}

export function ProjectDialog({
  project,
  onClose,
  onSaved,
}: {
  project?: ProjectView;
  onClose: () => void;
  onSaved?: (project: ProjectView) => void;
}) {
  const { member } = useSession();
  const create = useCreateProject();
  const update = useUpdateProject(true);
  const people = useAssigneeOptions(project?.leadId).filter((o) => o.value !== 'none');
  const [ownKey, setOwnKey] = useState(false);
  const form = useForm<CreateProjectInput, unknown, z.output<typeof createProjectSchema>>({
    resolver: zodResolver(createProjectSchema),
    defaultValues: {
      name: project?.name ?? '',
      key: project?.key ?? '',
      description: project?.description ?? null,
      leadId: project?.leadId ?? member.id,
      status: project?.status ?? 'ACTIVE',
      startDate: project?.startDate ?? null,
      endDate: project?.endDate ?? null,
      components: project?.components ?? [],
    },
  });
  const v = form.watch();
  const errors = form.formState.errors;
  const set = <K extends keyof CreateProjectInput>(field: K, value: CreateProjectInput[K]) =>
    form.setValue(field, value as never, { shouldValidate: form.formState.isSubmitted });
  const failure = create.error ?? update.error;

  const submit = form.handleSubmit((input) => {
    const options = {
      onSuccess: (saved: ProjectView) => {
        onSaved?.(saved);
        onClose();
      },
      onError: (error: Error) => {
        if (isDeferred(error)) return onClose();
        if (error instanceof ApiError && error.fields.key)
          form.setError('key', { message: error.fields.key });
      },
    };
    if (!project) return create.mutate(input, options);
    const { key: _key, ...patch } = input;
    update.mutate({ ...patch, id: project.id, version: project.version }, options);
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={project ? `Edit ${project.name}` : 'New project'}
        className="max-w-2xl"
        onInteractOutside={(e) => e.preventDefault()}
      >
        <form noValidate onSubmit={(e) => void submit(e)} className="flex min-h-0 flex-col">
          <DialogBody className="flex flex-col gap-4">
            {failure && !isDeferred(failure) && <Notice tone="danger">{errorMessage(failure)}</Notice>}
            <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
              <Field label="Name" error={errors.name?.message}>
                {(props) => (
                  <Input
                    {...props}
                    autoFocus
                    maxLength={80}
                    {...form.register('name', {
                      onChange: (e: { target: { value: string } }) => {
                        if (!project && !ownKey) set('key', suggestKey(e.target.value));
                      },
                    })}
                  />
                )}
              </Field>
              <Field
                label="Key"
                error={errors.key?.message}
                hint={
                  project
                    ? 'Cannot be changed'
                    : v.key
                      ? `${v.key.toUpperCase()}-001, …`
                      : 'Starts every issue number'
                }
              >
                {(props) => (
                  <Input
                    {...props}
                    disabled={Boolean(project)}
                    maxLength={10}
                    className="font-mono uppercase"
                    {...form.register('key', { onChange: () => setOwnKey(true) })}
                  />
                )}
              </Field>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                Description <span className="ml-1 font-normal text-ink-3">Optional</span>
              </span>
              <RichTextEditor
                value={project?.description ?? null}
                onChange={(doc) => set('description', doc)}
                label="Description"
                owner={project ? { projectId: project.id } : {}}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Lead">
                {(props) => (
                  <Select
                    {...props}
                    value={v.leadId ?? null}
                    options={people}
                    onChange={(id) => set('leadId', id)}
                  />
                )}
              </Field>
              <Field label="Status">
                {(props) => (
                  <Select
                    {...props}
                    value={v.status ?? 'ACTIVE'}
                    options={PROJECT_STATUSES.filter((s) => s !== 'ARCHIVED').map((s) => ({
                      value: s,
                      label: PROJECT_STATUS_LABELS[s],
                    }))}
                    onChange={(status) => set('status', status)}
                  />
                )}
              </Field>
              <Field label="Start date">
                {(props) => (
                  <DatePicker {...props} value={v.startDate ?? null} onChange={(d) => set('startDate', d)} />
                )}
              </Field>
              <Field label="End date" error={errors.endDate?.message}>
                {(props) => (
                  <DatePicker
                    {...props}
                    min={v.startDate ?? undefined}
                    value={v.endDate ?? null}
                    onChange={(d) => set('endDate', d)}
                  />
                )}
              </Field>
            </div>
            <Field
              label="Components"
              optional
              hint="Parts of the project, such as API or Checkout. Press Enter after each."
            >
              {(props) => (
                <TagInput
                  {...props}
                  values={v.components ?? []}
                  onChange={(tags) => set('components', tags)}
                />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={create.isPending || update.isPending}>
              {project ? 'Save' : 'Create project'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
