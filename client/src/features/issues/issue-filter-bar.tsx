import { Search, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { MultiSelect, Select } from '@/components/ui/select';
import { useConfig } from '@/features/auth/session';
import { useProject } from '@/features/projects/api';
import { useSprints } from '@/features/sprints/api';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useEpics } from './api';
import { useAssigneeOptions, usePriorityOptions, useStatusOptions, useTypeOptions } from './fields';
import type { IssueFilterState, ListFilter } from './use-issue-filters';

function SearchField({ state }: { state: IssueFilterState }) {
  const [text, setText] = useState(state.q);
  const settled = useDebounced(text);
  const { set, q } = state;
  useEffect(() => {
    set({ q: settled });
  }, [settled, set]);
  // "Clear filters" and the back button change the address from outside.
  useEffect(() => setText(q), [q]);
  return (
    <div className="relative">
      <Search aria-hidden className="pointer-events-none absolute top-1.5 left-2 size-4 text-ink-3" />
      <Input
        type="search"
        aria-label="Search these issues"
        placeholder="Search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-7 w-44 pl-7.5"
      />
    </div>
  );
}

export function IssueFilterBar({
  state,
  projectId,
  hide = [],
  children,
}: {
  state: IssueFilterState;
  /** Adds the filters that belong to one project. */
  projectId?: string | undefined;
  hide?: (ListFilter | 'sprint' | 'overdue')[];
  children?: ReactNode;
}) {
  const { labels } = useConfig();
  const { data: project } = useProject(projectId);
  const { data: sprints = [] } = useSprints(projectId);
  const { data: epics = [] } = useEpics(projectId);
  const statuses = useStatusOptions();
  const types = useTypeOptions();
  const priorities = usePriorityOptions();
  const people = useAssigneeOptions();
  const filters: { name: ListFilter; label: string; options: { value: string; label: string }[] }[] = [
    { name: 'status', label: 'Status', options: statuses },
    { name: 'assignee', label: 'Assignee', options: people },
    { name: 'priority', label: 'Priority', options: priorities },
    { name: 'type', label: 'Type', options: types },
    {
      name: 'epic',
      label: 'Epic',
      options: epics.length
        ? [
            ...epics.filter((e) => e.status !== 'DONE'),
            ...epics.filter((e) => e.status === 'DONE'),
            { id: 'none', title: 'No epic' },
          ].map((e) => ({ value: e.id, label: e.title }))
        : [],
    },
    { name: 'label', label: 'Label', options: labels.map((l) => ({ value: l, label: l })) },
    {
      name: 'component',
      label: 'Component',
      options: (project?.components ?? []).map((c) => ({ value: c, label: c })),
    },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchField state={state} />
      {filters
        .filter((f) => !hide.includes(f.name) && f.options.length > 0)
        .map(({ name, label, options }) => (
          <MultiSelect
            key={name}
            variant="filter"
            label={label}
            values={state.list(name)}
            options={options}
            onChange={(values) => state.set({ [name]: values })}
          />
        ))}
      {!hide.includes('sprint') && sprints.length > 0 && (
        <Select
          variant="filter"
          aria-label="Sprint"
          value={state.sprint ?? 'all'}
          onChange={(value) => state.set({ sprint: value === 'all' ? null : value })}
          options={[
            { value: 'all', label: 'Any sprint' },
            { value: 'none', label: 'Backlog only' },
            ...sprints.map((s) => ({ value: s.id, label: s.name })),
          ]}
          className={cn(state.sprint && 'border-solid border-accent bg-accent-soft text-accent-ink')}
        />
      )}
      {!hide.includes('overdue') && (
        <button
          type="button"
          aria-pressed={state.overdue}
          onClick={() => state.set({ overdue: state.overdue ? null : '1' })}
          className="h-7 rounded-md border border-dashed border-line-strong px-2.5 text-sm text-ink-2 hover:bg-sunken hover:text-ink aria-pressed:border-solid aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-ink"
        >
          Overdue
        </button>
      )}
      {state.active && (
        <Button variant="ghost" size="sm" onClick={state.clear}>
          <X /> Clear
        </Button>
      )}
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}
