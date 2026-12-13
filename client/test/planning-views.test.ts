import type { CalendarItem, TimeReport, WorklogView } from '@worknest/shared';
import { describe, expect, it } from 'vitest';
import { timeSeries } from '@/components/charts/time-chart';
import { layoutSpans } from '@/features/calendar/layout';
import { buildTimesheet } from '@/features/worklogs/timesheet';

const week = [
  '2026-06-15',
  '2026-06-16',
  '2026-06-17',
  '2026-06-18',
  '2026-06-19',
  '2026-06-20',
  '2026-06-21',
];
const sprint = (id: string, date: string, endDate: string) =>
  ({ id, kind: 'SPRINT', title: id, date, endDate }) as CalendarItem;

describe('calendar spans', () => {
  it('cuts sprints at the edges of the week and marks which ends are real', () => {
    const [span] = layoutSpans([sprint('a', '2026-06-10', '2026-06-17')], week);
    expect(span).toMatchObject({ lane: 0, start: 0, length: 3, opens: false, closes: true });
  });
  it('stacks overlapping sprints and reuses a lane once it is free', () => {
    const spans = layoutSpans(
      [
        sprint('a', '2026-06-15', '2026-06-16'),
        sprint('b', '2026-06-16', '2026-06-19'),
        sprint('c', '2026-06-18', '2026-06-25'),
        sprint('elsewhere', '2026-07-01', '2026-07-09'),
      ],
      week,
    );
    expect(spans.map((s) => [s.item.id, s.lane, s.start, s.length])).toEqual([
      ['a', 0, 0, 2],
      ['b', 1, 1, 4],
      ['c', 0, 3, 4],
    ]);
  });
});

describe('timesheet', () => {
  it('adds up entries per issue and day', () => {
    const entry = (issueId: string, date: string, minutes: number) =>
      ({ issueId, date, minutes, memberId: 'm' }) as WorklogView;
    const rows = buildTimesheet(
      [entry('x', '2026-06-15', 30), entry('y', '2026-06-16', 90), entry('x', '2026-06-15', 15)],
      week,
      'issueId',
    );
    expect(rows.map((r) => [r.key, r.total])).toEqual([
      ['y', 90],
      ['x', 45],
    ]);
    expect(rows[1]!.minutes).toEqual([45, 0, 0, 0, 0, 0, 0]);
  });
});

describe('hours per day', () => {
  const report = (byDay: TimeReport['byDay']): TimeReport => ({
    totalMinutes: 0,
    byMember: [],
    byProject: [],
    byDay,
  });
  it('shows every day of a short period, also the empty ones', () => {
    const points = timeSeries(report([{ date: '2026-06-16', minutes: 90 }]), week[0]!, week[2]!, 1);
    expect(points.map((p) => p.hours)).toEqual([0, 1.5, 0]);
  });
  it('adds days up per week in a long period', () => {
    const points = timeSeries(
      report([
        { date: '2026-06-16', minutes: 60 },
        { date: '2026-06-18', minutes: 60 },
      ]),
      '2026-06-01',
      '2026-07-12',
      1,
    );
    expect(points).toHaveLength(6);
    expect(points.find((p) => p.date === '2026-06-15')?.hours).toBe(2);
  });
});
