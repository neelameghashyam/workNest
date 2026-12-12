import { differenceInCalendarDays, format, isSameYear, parseISO } from 'date-fns';

/** `2026-06-17` is a calendar date, so it is read in local time and never shifts by a day. */
export const parseDay = (day: string) => parseISO(day);

export function formatDay(day: string | null | undefined): string {
  if (!day) return '';
  const date = parseDay(day);
  return format(date, isSameYear(date, new Date()) ? 'd MMM' : 'd MMM yyyy');
}

/** "Today", "Tomorrow" or a short date. */
export function formatDue(day: string, today: string): string {
  const distance = differenceInCalendarDays(parseDay(day), parseDay(today));
  if (distance === 0) return 'Today';
  if (distance === 1) return 'Tomorrow';
  if (distance === -1) return 'Yesterday';
  return formatDay(day);
}

export const formatDateTime = (at: string) => format(parseISO(at), "d MMM yyyy 'at' HH:mm");

export function timeAgo(at: string): string {
  const date = parseISO(at);
  const seconds = (Date.now() - date.getTime()) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86_400) return plural(Math.floor(seconds / 86_400), 'day') + ' ago';
  return format(date, isSameYear(date, new Date()) ? 'd MMM' : 'd MMM yyyy');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1024;
    unit++;
  } while (value >= 1024 && unit < units.length - 1);
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;
export const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
