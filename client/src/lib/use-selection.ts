import { useMemo, useRef, useState } from 'react';

/** The ids from one to the other, in the order shown. */
export function rangeBetween(shown: readonly string[], from: string | null, to: string): string[] {
  const [a, b] = [from === null ? -1 : shown.indexOf(from), shown.indexOf(to)];
  if (a < 0 || b < 0) return [to];
  return shown.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/** Chosen rows of a list. Only what is on screen counts, so a filter never hides part of a change. */
export function useSelection(shown: readonly string[]) {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  /** Where a range starts: the row that was clicked last. */
  const anchor = useRef<string | null>(null);
  const chosen = useMemo(() => new Set(shown.filter((id) => ids.has(id))), [shown, ids]);
  const put = (changed: readonly string[], on: boolean) =>
    setIds(() => {
      const next = new Set(chosen);
      for (const id of changed)
        if (on) next.add(id);
        else next.delete(id);
      return next;
    });
  return {
    ids: chosen,
    /** Changes one row, or everything since the last clicked row. */
    toggle: (id: string, range: boolean) => {
      put(range ? rangeBetween(shown, anchor.current, id) : [id], !chosen.has(id));
      anchor.current = id;
    },
    all: chosen.size === 0 ? false : chosen.size === shown.length ? true : ('indeterminate' as const),
    toggleAll: () => put(shown, chosen.size < shown.length),
    clear: () => setIds(new Set()),
  };
}
export type Selection = ReturnType<typeof useSelection>;
