import { ISSUE_STATUSES, type AppConfig, type IssueStatus } from '@worknest/shared';
import { StatusGlyph } from '@/components/common/glyphs';
import { Checkbox, Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/field';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useConfig } from '@/features/auth/session';
import { useUpdateConfig } from './api';
import { SettingRow, SettingsForm, useDraft } from './section';

type Transitions = NonNullable<AppConfig['transitions']>;

/** A sensible start for a new rule: one step forward or back. */
export const neighbours = (): Transitions =>
  Object.fromEntries(
    ISSUE_STATUSES.map((status, i) => [
      status,
      [ISSUE_STATUSES[i - 1], ISSUE_STATUSES[i + 1]].filter((s): s is IssueStatus => s !== undefined),
    ]),
  ) as Transitions;

function Statuses() {
  const { statusLabels, wipLimits } = useConfig();
  const draft = useDraft({ statusLabels, wipLimits });
  const save = useUpdateConfig();
  const { value, set } = draft;
  const labels = ISSUE_STATUSES.map((s) => value.statusLabels[s].trim().toLowerCase());
  const error = labels.some((l) => !l)
    ? 'Every status needs a name'
    : new Set(labels).size < labels.length
      ? 'Two statuses have the same name'
      : undefined;
  return (
    <SettingsForm
      title="Statuses"
      description="Issues move through these six steps. A limit warns on the board when a column holds too much work at once."
      dirty={draft.dirty}
      saving={save.isPending}
      error={error}
      onSave={() => save.mutate(value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <ul className="flex flex-col gap-2">
        <li aria-hidden className="flex gap-3 text-xs text-ink-3">
          <span className="w-4" />
          <span className="w-full max-w-64">Name</span>
          <span className="w-24">Limit</span>
        </li>
        {ISSUE_STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-3">
            <StatusGlyph status={status} />
            <Input
              aria-label={`Name of ${statusLabels[status]}`}
              className="max-w-64"
              maxLength={30}
              value={value.statusLabels[status]}
              onChange={(e) => set({ statusLabels: { ...value.statusLabels, [status]: e.target.value } })}
            />
            {status === 'DONE' || status === 'BACKLOG' ? (
              <span className="w-24 text-sm text-ink-3">No limit</span>
            ) : (
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                placeholder="No limit"
                aria-label={`Limit for ${statusLabels[status]}`}
                className="w-24"
                value={value.wipLimits[status] ?? ''}
                onChange={(e) => {
                  const { [status]: _old, ...others } = value.wipLimits;
                  const limit = Math.min(99, Math.trunc(e.target.valueAsNumber));
                  set({ wipLimits: limit >= 1 ? { ...others, [status]: limit } : others });
                }}
              />
            )}
          </li>
        ))}
      </ul>
    </SettingsForm>
  );
}

function Moves() {
  const { statusLabels, transitions } = useConfig();
  const draft = useDraft({ transitions });
  const save = useUpdateConfig();
  const rules = draft.value.transitions;
  const stuck = rules && ISSUE_STATUSES.find((s) => rules[s].length === 0);
  return (
    <SettingsForm
      title="Allowed moves"
      dirty={draft.dirty}
      saving={save.isPending}
      error={stuck ? `Issues could never leave “${statusLabels[stuck]}”` : undefined}
      onSave={() => save.mutate(draft.value, { onSuccess: draft.reset })}
      onDiscard={draft.reset}
    >
      <SettingRow
        id="restrict-moves"
        label="Restrict how issues move"
        hint="When off, an issue can go from any status to any other."
      >
        <Switch
          id="restrict-moves"
          aria-describedby="restrict-moves-hint"
          checked={rules !== null}
          onCheckedChange={(on) => draft.set({ transitions: on ? (transitions ?? neighbours()) : null })}
        />
      </SettingRow>
      {rules && (
        <div className="rounded-md border border-line">
          <Table className="min-w-160">
            <caption className="sr-only">Moves that are allowed, from the row to the column</caption>
            <thead>
              <tr>
                <Th>From</Th>
                {ISSUE_STATUSES.map((to) => (
                  <Th key={to} className="text-center">
                    {statusLabels[to]}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ISSUE_STATUSES.map((from) => (
                <Tr key={from}>
                  <th
                    scope="row"
                    className="h-10 border-b border-line text-left text-sm font-normal whitespace-nowrap group-last/row:border-b-0"
                  >
                    <span className="flex items-center gap-2">
                      <StatusGlyph status={from} /> {statusLabels[from]}
                    </span>
                  </th>
                  {ISSUE_STATUSES.map((to) => (
                    <Td key={to} className="text-center">
                      {from === to ? (
                        <span aria-hidden className="text-ink-3">
                          –
                        </span>
                      ) : (
                        <Checkbox
                          className="mx-auto"
                          aria-label={`${statusLabels[from]} to ${statusLabels[to]}`}
                          checked={rules[from].includes(to)}
                          onCheckedChange={(on) =>
                            draft.set({
                              transitions: {
                                ...rules,
                                [from]: ISSUE_STATUSES.filter((s) =>
                                  s === to ? on === true : rules[from].includes(s),
                                ),
                              },
                            })
                          }
                        />
                      )}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </SettingsForm>
  );
}

export const WorkflowSection = () => (
  <>
    <Statuses />
    <Moves />
  </>
);
