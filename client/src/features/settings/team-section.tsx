import { Link } from 'react-router';
import { Switch } from '@/components/ui/controls';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { useSession } from '@/features/auth/session';
import { useUpdateConfig } from './api';
import { SettingRow, SettingsForm, useDraft } from './section';

const HOURS = [
  { value: '24', label: '1 day' },
  { value: '72', label: '3 days' },
  { value: '168', label: '7 days' },
  { value: '336', label: '14 days' },
];
const DAYS = [
  { value: '0', label: 'On the day itself' },
  { value: '1', label: '1 day before' },
  { value: '2', label: '2 days before' },
  { value: '3', label: '3 days before' },
  { value: '7', label: '7 days before' },
];
/** Keeps a value that was set through the API visible. */
const withCurrent = (options: { value: string; label: string }[], value: string, unit: string) =>
  options.some((o) => o.value === value) ? options : [...options, { value, label: `${value} ${unit}` }];

export function TeamSection() {
  const { config, isOwner } = useSession();
  const { membersManageSprints, invitationTtlHours, dueReminderDays } = config;
  const draft = useDraft({ membersManageSprints, invitationTtlHours, dueReminderDays });
  const save = useUpdateConfig();
  const { value, set } = draft;
  const hours = String(value.invitationTtlHours);
  const days = String(value.dueReminderDays);
  return (
    <SettingsForm
      title="Team"
      description={
        <>
          People are invited and removed on the{' '}
          <Link to="/team" className="underline hover:text-ink">
            team page
          </Link>
          .
        </>
      }
      dirty={draft.dirty}
      saving={save.isPending}
      onSave={() => save.mutate(value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <SettingRow
        id="members-sprints"
        label="Members can manage sprints"
        hint="Lets members create, start and complete sprints. Planning issues into sprints is always allowed."
      >
        <Switch
          id="members-sprints"
          aria-describedby="members-sprints-hint"
          checked={value.membersManageSprints}
          onCheckedChange={(on) => set({ membersManageSprints: on })}
        />
      </SettingRow>
      <Field label="Deadline reminders" hint="Assignees are notified this long before an issue is due.">
        {(props) => (
          <Select
            {...props}
            className="max-w-sm"
            disabled={!isOwner}
            value={days}
            onChange={(next) => set({ dueReminderDays: Number(next) })}
            options={withCurrent(DAYS, days, 'days before')}
          />
        )}
      </Field>
      <Field label="Invitation links work for">
        {(props) => (
          <Select
            {...props}
            className="max-w-sm"
            disabled={!isOwner}
            value={hours}
            onChange={(next) => set({ invitationTtlHours: Number(next) })}
            options={withCurrent(HOURS, hours, 'hours')}
          />
        )}
      </Field>
    </SettingsForm>
  );
}
