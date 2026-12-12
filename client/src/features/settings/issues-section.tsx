import { ISSUE_TYPES, PRIORITIES } from '@worknest/shared';
import { PriorityGlyph, TypeIcon } from '@/components/common/glyphs';
import { Switch } from '@/components/ui/controls';
import { Field, Input } from '@/components/ui/field';
import { TagInput } from '@/components/ui/tag-input';
import { useConfig } from '@/features/auth/session';
import { useUpdateConfig } from './api';
import { SettingsForm, useDraft } from './section';

function Types() {
  const { typeLabels, enabledTypes } = useConfig();
  const draft = useDraft({ typeLabels, enabledTypes });
  const save = useUpdateConfig();
  const { value, set } = draft;
  // A subtask cannot stand on its own, so it does not count as something to create.
  const usable = value.enabledTypes.some((t) => t !== 'SUBTASK');
  const error = !usable
    ? 'Keep at least one type besides subtasks'
    : ISSUE_TYPES.some((t) => !value.typeLabels[t].trim())
      ? 'Every type needs a name'
      : undefined;
  return (
    <SettingsForm
      title="Issue types"
      description="Types that are switched off cannot be chosen any more. Existing issues keep theirs."
      dirty={draft.dirty}
      saving={save.isPending}
      error={error}
      onSave={() => save.mutate(value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <ul className="flex flex-col gap-2">
        {ISSUE_TYPES.map((type) => (
          <li key={type} className="flex items-center gap-3">
            <TypeIcon type={type} />
            <Input
              aria-label={`Name of ${typeLabels[type]}`}
              className="max-w-64"
              maxLength={30}
              value={value.typeLabels[type]}
              onChange={(e) => set({ typeLabels: { ...value.typeLabels, [type]: e.target.value } })}
            />
            <Switch
              aria-label={`Use ${typeLabels[type]}`}
              checked={value.enabledTypes.includes(type)}
              onCheckedChange={(on) =>
                set({
                  enabledTypes: ISSUE_TYPES.filter((t) => (t === type ? on : value.enabledTypes.includes(t))),
                })
              }
            />
          </li>
        ))}
      </ul>
    </SettingsForm>
  );
}

function Priorities() {
  const { priorityLabels } = useConfig();
  const draft = useDraft({ priorityLabels });
  const save = useUpdateConfig();
  const { value, set } = draft;
  return (
    <SettingsForm
      title="Priorities"
      dirty={draft.dirty}
      saving={save.isPending}
      error={
        PRIORITIES.some((p) => !value.priorityLabels[p].trim()) ? 'Every priority needs a name' : undefined
      }
      onSave={() => save.mutate(value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <ul className="flex flex-col gap-2">
        {PRIORITIES.map((priority) => (
          <li key={priority} className="flex items-center gap-3">
            <PriorityGlyph priority={priority} />
            <Input
              aria-label={`Name of ${priorityLabels[priority]}`}
              className="max-w-64"
              maxLength={30}
              value={value.priorityLabels[priority]}
              onChange={(e) =>
                set({ priorityLabels: { ...value.priorityLabels, [priority]: e.target.value } })
              }
            />
          </li>
        ))}
      </ul>
    </SettingsForm>
  );
}

function Labels() {
  const { labels } = useConfig();
  const draft = useDraft({ labels });
  const save = useUpdateConfig();
  return (
    <SettingsForm
      title="Labels"
      dirty={draft.dirty}
      saving={save.isPending}
      error={draft.value.labels.length > 100 ? 'Keep at most 100 labels' : undefined}
      onSave={() => save.mutate(draft.value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <Field
        label="Suggested labels"
        hint="Removing one here stops suggesting it. Issues that already have it keep it."
      >
        {(props) => (
          <TagInput
            {...props}
            placeholder="Type a label and press Enter"
            values={draft.value.labels}
            onChange={(next) => draft.set({ labels: next })}
          />
        )}
      </Field>
    </SettingsForm>
  );
}

export const IssuesSection = () => (
  <>
    <Types />
    <Priorities />
    <Labels />
  </>
);
