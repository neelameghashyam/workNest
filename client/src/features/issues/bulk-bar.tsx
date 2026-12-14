import { BULK_LIMIT, TRASH_DAYS, type BulkUpdateInput, type IssueSummary } from '@worknest/shared';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { MultiSelect, Select, type Option } from '@/components/ui/select';
import { useConfig } from '@/features/auth/session';
import { useSprints } from '@/features/sprints/api';
import { plural } from '@/lib/format';
import type { Selection } from '@/lib/use-selection';
import { useBulkDelete, useBulkUpdate, useEpics } from './api';
import { useAssigneeOptions, usePriorityOptions, useStatusOptions } from './fields';

const NONE = 'none';
const idOf = (value: string) => (value === NONE ? null : value);

function Action<T extends string>({
  label,
  options,
  onPick,
}: {
  label: string;
  options: Option<T>[];
  onPick: (value: T) => void;
}) {
  return (
    <Select
      variant="filter"
      aria-label={`${label} of the selected issues`}
      placeholder={label}
      value={null}
      options={options}
      onChange={onPick}
    />
  );
}

/** Sprints and epics belong to one project, so these are only offered inside one. */
function ProjectActions({
  projectId,
  onChange,
}: {
  projectId: string;
  onChange: (change: BulkUpdateInput['change']) => void;
}) {
  const { data: sprints = [] } = useSprints(projectId);
  const { data: epics = [] } = useEpics(projectId);
  return (
    <>
      <Action
        label="Sprint"
        options={[
          ...sprints.filter((s) => s.status !== 'COMPLETED').map((s) => ({ value: s.id, label: s.name })),
          { value: NONE, label: 'Backlog' },
        ]}
        onPick={(id) => onChange({ sprintId: idOf(id) })}
      />
      {epics.length > 0 && (
        <Action
          label="Epic"
          options={[
            ...epics.filter((e) => e.status !== 'DONE').map((e) => ({ value: e.id, label: e.title })),
            { value: NONE, label: 'No epic' },
          ]}
          onPick={(id) => onChange({ epicId: idOf(id) })}
        />
      )}
    </>
  );
}

/** What can be done with the selected issues. Stays at the bottom of the window while there are any. */
export function BulkBar({
  issues,
  selection,
  projectId,
}: {
  /** The issues the selection is made from. */
  issues: readonly IssueSummary[];
  selection: Selection;
  projectId?: string | undefined;
}) {
  const { labels } = useConfig();
  const update = useBulkUpdate();
  const remove = useBulkDelete();
  const statuses = useStatusOptions();
  const people = useAssigneeOptions();
  const priorities = usePriorityOptions();
  const chosen = issues.filter((i) => selection.ids.has(i.id));
  if (!chosen.length) return null;
  const issueIds = chosen.map((i) => i.id);
  const apply = (change: BulkUpdateInput['change']) => update.mutate({ issues: chosen, change });
  const onAll = labels.filter((l) => chosen.every((i) => i.labels.includes(l)));
  const count = (label: string) => chosen.filter((i) => i.labels.includes(label)).length;
  const known = [...new Set([...labels, ...chosen.flatMap((i) => i.labels)])];
  const tooMany = chosen.length > BULK_LIMIT;

  return (
    <div
      role="region"
      aria-label="Selected issues"
      className="fixed bottom-3 left-1/2 z-40 flex w-max max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-md border border-line-strong bg-raised py-2 pr-2 pl-4 text-sm shadow-pop"
    >
      <span role="status" className="tnum mr-1 whitespace-nowrap">
        {plural(chosen.length, 'issue')} selected
      </span>
      {tooMany ? (
        <span className="text-danger">{BULK_LIMIT} at most can be changed at once</span>
      ) : (
        <>
          <Action label="Status" options={statuses} onPick={(status) => apply({ status })} />
          <Action label="Assignee" options={people} onPick={(id) => apply({ assigneeId: idOf(id) })} />
          <Action label="Priority" options={priorities} onPick={(priority) => apply({ priority })} />
          <MultiSelect
            variant="filter"
            aria-label="Labels of the selected issues"
            placeholder="Labels"
            // Always says "Labels": what the issues share is marked in the list.
            summary="Labels"
            values={onAll}
            options={known.map((label) => {
              const n = count(label);
              return { value: label, label, ...(n && n < chosen.length ? { hint: `On ${n}` } : {}) };
            })}
            onChange={(next) => {
              const addLabels = next.filter((l) => !onAll.includes(l));
              const removeLabels = onAll.filter((l) => !next.includes(l));
              apply(addLabels.length ? { addLabels } : { removeLabels });
            }}
            onCreate={(label) => apply({ addLabels: [label] })}
          />
          {projectId && <ProjectActions projectId={projectId} onChange={apply} />}
          <ConfirmDialog
            trigger={
              <Button variant="ghost" size="sm" className="text-danger">
                <Trash2 /> Delete
              </Button>
            }
            title={`Delete ${plural(chosen.length, 'issue')}?`}
            description={`${chosen.length === 1 ? 'It moves' : 'They move'} to the trash with subtasks, comments, files and logged time. You can restore everything for ${TRASH_DAYS} days. Issues you may not delete are left as they are.`}
            action="Delete"
            onConfirm={() => remove.mutateAsync(issueIds).then(selection.clear)}
          />
        </>
      )}
      <Button variant="ghost" size="sm" onClick={selection.clear}>
        Clear
      </Button>
    </div>
  );
}
