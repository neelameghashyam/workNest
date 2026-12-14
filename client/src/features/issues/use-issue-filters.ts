import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { IssueFilters } from './api';

const LISTS = {
  status: 'status',
  type: 'type',
  priority: 'priority',
  assignee: 'assigneeId',
  label: 'label',
  component: 'component',
  epic: 'epicId',
} as const;
export type ListFilter = keyof typeof LISTS;
const NAMES = [...Object.keys(LISTS), 'sprint', 'overdue', 'q'];

/** Filters and sorting kept in the address, so a filtered view can be bookmarked and shared. */
export function useIssueFilters() {
  const [params, setParams] = useSearchParams();
  const set = useCallback(
    (changes: Record<string, string | readonly string[] | null>) =>
      setParams(
        (current) => {
          for (const [name, value] of Object.entries(changes)) {
            const text = typeof value === 'string' ? value : value?.join(',');
            if (text) current.set(name, text);
            else current.delete(name);
          }
          return current;
        },
        { replace: true },
      ),
    [setParams],
  );
  const text = params.toString();
  return useMemo(() => {
    const now = new URLSearchParams(text);
    const list = (name: ListFilter) => now.get(name)?.split(',').filter(Boolean) ?? [];
    const filters: IssueFilters = {};
    for (const name of Object.keys(LISTS) as ListFilter[]) {
      const values = list(name);
      if (values.length) filters[LISTS[name]] = values;
    }
    const sprint = now.get('sprint');
    const q = now.get('q');
    if (sprint) filters.sprintId = sprint;
    if (q) filters.q = q;
    if (now.get('overdue')) filters.overdue = true;
    return {
      filters,
      list,
      sprint,
      q: q ?? '',
      overdue: Boolean(now.get('overdue')),
      sort: now.get('sort'),
      order: (now.get('order') ?? 'asc') as 'asc' | 'desc',
      group: now.get('group') ?? 'none',
      active: NAMES.some((name) => now.get(name)),
      set,
      clear: () => set(Object.fromEntries(NAMES.map((name) => [name, null]))),
    };
  }, [text, set]);
}
export type IssueFilterState = ReturnType<typeof useIssueFilters>;
