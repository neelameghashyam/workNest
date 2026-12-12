import { Input, Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { useSession } from '@/features/auth/session';
import { timeZones } from '@/lib/time-zones';
import { useUpdateWorkspace } from './api';
import { SettingsForm, useDraft } from './section';

export function GeneralSection() {
  const { workspace, isOwner } = useSession();
  const { name, timezone, weekStartsOn } = workspace;
  const draft = useDraft({ name, timezone, weekStartsOn });
  const save = useUpdateWorkspace();
  const missing = draft.value.name.trim() ? undefined : 'The workspace needs a name';
  return (
    <SettingsForm
      title="Workspace"
      dirty={draft.dirty}
      saving={save.isPending}
      error={missing}
      onSave={() => save.mutate(draft.value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <Field label="Name">
        {(props) => (
          <Input
            {...props}
            className="max-w-sm"
            maxLength={60}
            value={draft.value.name}
            onChange={(e) => draft.set({ name: e.target.value })}
          />
        )}
      </Field>
      <Field label="Time zone" hint="Decides when a day starts, and with it what counts as overdue.">
        {(props) => (
          <Select
            {...props}
            className="max-w-sm"
            searchable
            disabled={!isOwner}
            value={draft.value.timezone}
            onChange={(next) => draft.set({ timezone: next })}
            options={timeZones}
          />
        )}
      </Field>
      <Field label="Week starts on">
        {(props) => (
          <Select
            {...props}
            className="max-w-sm"
            disabled={!isOwner}
            value={String(draft.value.weekStartsOn)}
            onChange={(next) => draft.set({ weekStartsOn: next === '0' ? 0 : 1 })}
            options={[
              { value: '1', label: 'Monday' },
              { value: '0', label: 'Sunday' },
            ]}
          />
        )}
      </Field>
    </SettingsForm>
  );
}
