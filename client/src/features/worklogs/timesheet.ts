import type { WorklogView } from '@worknest/shared';

export interface TimesheetRow {
  key: string;
  /** Any entry of the row, for its names and links. */
  sample: WorklogView;
  minutes: number[];
  total: number;
}

/** Adds entries up per row and day. Rows with the most time come first. */
export function buildTimesheet(
  entries: WorklogView[],
  days: string[],
  by: 'issueId' | 'memberId',
): TimesheetRow[] {
  const rows = new Map<string, TimesheetRow>();
  for (const entry of entries) {
    const column = days.indexOf(entry.date);
    if (column < 0) continue;
    const key = entry[by];
    let row = rows.get(key);
    if (!row) rows.set(key, (row = { key, sample: entry, minutes: days.map(() => 0), total: 0 }));
    row.minutes[column]! += entry.minutes;
    row.total += entry.minutes;
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}
