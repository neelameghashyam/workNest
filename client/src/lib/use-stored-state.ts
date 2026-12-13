import { useCallback, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
/** Values by name, parsed once, so every reader gets the same object until it changes. */
const values = new Map<string, unknown>();

function read<T>(name: string, initial: T): T {
  if (!values.has(name)) {
    try {
      const saved = localStorage.getItem(name);
      values.set(name, saved === null ? initial : JSON.parse(saved));
    } catch {
      values.set(name, initial);
    }
  }
  return values.get(name) as T;
}

/** State remembered in this browser and shared by every component using the same key. */
export function useStoredState<T>(key: string, initial: T) {
  const name = `worknest.${key}`;
  const value = useSyncExternalStore(subscribe, () => read(name, initial));
  const store = useCallback(
    (next: T) => {
      values.set(name, next);
      try {
        localStorage.setItem(name, JSON.stringify(next));
      } catch {
        // Private windows may refuse storage. The value still works for this visit.
      }
      listeners.forEach((listener) => listener());
    },
    [name],
  );
  return [value, store] as const;
}
