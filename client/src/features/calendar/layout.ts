import { daysBetween, type CalendarItem } from '@worknest/shared';

export interface Span {
  item: CalendarItem;
  /** Position from the top, so overlapping sprints never cover each other. */
  lane: number;
  /** First column and number of columns within the week. */
  start: number;
  length: number;
  /** Whether the sprint itself begins or ends in this week, or only passes through. */
  opens: boolean;
  closes: boolean;
}

/** Places the sprints that touch a week in as few lanes as possible. */
export function layoutSpans(items: CalendarItem[], days: string[]): Span[] {
  const first = days[0]!;
  const last = days.at(-1)!;
  const taken: string[] = [];
  return items
    .filter((i) => i.kind === 'SPRINT' && i.endDate !== null && i.date <= last && i.endDate >= first)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((item) => {
      const from = item.date < first ? first : item.date;
      const to = item.endDate! > last ? last : item.endDate!;
      let lane = taken.findIndex((until) => until < from);
      if (lane < 0) lane = taken.length;
      taken[lane] = to;
      return {
        item,
        lane,
        start: daysBetween(first, from),
        length: daysBetween(from, to) + 1,
        opens: item.date >= first,
        closes: item.endDate! <= last,
      };
    });
}
