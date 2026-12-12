import { useCallback, useState } from 'react';

/** State remembered in this browser. Anything unreadable falls back to the initial value. */
export function useStoredState<T>(key: string, initial: T) {
  const name = `worknest.${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(name);
      return saved === null ? initial : (JSON.parse(saved) as T);
    } catch {
      return initial;
    }
  });
  const store = useCallback(
    (next: T) => {
      setValue(next);
      try {
        localStorage.setItem(name, JSON.stringify(next));
      } catch {
        // Private windows may refuse storage. The value still works for this visit.
      }
    },
    [name],
  );
  return [value, store] as const;
}
