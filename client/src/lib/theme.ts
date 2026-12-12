import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
const KEY = 'worknest.theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

const read = (): Theme => {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : 'system';
};
export const isDark = () => read() === 'dark' || (read() === 'system' && media.matches);

function apply() {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((listener) => listener());
}
media.addEventListener('change', apply);

export function setTheme(theme: Theme) {
  localStorage.setItem(KEY, theme);
  apply();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useTheme = () => useSyncExternalStore(subscribe, read);
