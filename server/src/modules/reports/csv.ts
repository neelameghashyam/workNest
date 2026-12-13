import { daysBetween, type CsvReport } from '@worknest/shared';
import type { AppContext } from '../../context';
import { listIssues } from '../issues/issues.queries';
import { listWorklogs } from '../issues/worklogs.service';
import { getConfig, workspaceToday } from '../settings/settings.service';
import { reports } from './reports.service';

/** Makes Excel read the file as UTF-8. */
const BYTE_ORDER_MARK = String.fromCharCode(0xfeff);

type Cell = string | number | null;

/** Quotes every text cell and defuses values a spreadsheet would run as a formula. */
export function toCsv(rows: Cell[][]): string {
  const cell = (value: Cell) => {
    if (value === null) return '';
    if (typeof value === 'number') return String(value);
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  return `${BYTE_ORDER_MARK}${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}

const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

export function csvReport(
  ctx: AppContext,
  report: CsvReport,
  query: { from?: string | undefined; to?: string | undefined; projectId?: string | undefined },
): string {
  const { storage } = ctx;
  const config = getConfig(storage);
  const bundle = reports(ctx, query);
  const member = (id: string | null) => (id ? (storage.get('members', id)?.name ?? 'Unknown') : 'Unassigned');
  const project = (id: string) => storage.get('projects', id)?.name ?? '';

  switch (report) {
    case 'projects':
      return toCsv([
        ['Project', 'Issues', 'Done', 'Overdue', 'Estimated hours', 'Logged hours'],
        ...bundle.projects.map((p) => [
          project(p.projectId),
          p.total,
          p.done,
          p.overdue,
          hours(p.estimateMinutes),
          hours(p.loggedMinutes),
        ]),
      ]);
    case 'issues':
      return toCsv([
        [
          'Key',
          'Title',
          'Project',
          'Type',
          'Status',
          'Priority',
          'Assignee',
          'Reporter',
          'Due',
          'Estimated hours',
          'Logged hours',
          'Points',
          'Created',
          'Completed',
        ],
        ...listIssues(ctx, { projectId: query.projectId, sort: 'key' }).map((i) => [
          i.key,
          i.title,
          project(i.projectId),
          config.typeLabels[i.type],
          config.statusLabels[i.status],
          config.priorityLabels[i.priority],
          member(i.assigneeId),
          member(i.reporterId),
          i.dueDate,
          i.estimateMinutes === null ? null : hours(i.estimateMinutes),
          hours(i.loggedMinutes),
          i.storyPoints,
          i.createdAt.slice(0, 10),
          i.completedAt?.slice(0, 10) ?? null,
        ]),
      ]);
    case 'workload':
      return toCsv([
        ['Assignee', 'Open issues', 'Open estimate (hours)', ...Object.values(config.statusLabels)],
        ...bundle.byAssignee.map((row) => [
          member(row.memberId),
          row.open,
          hours(row.estimateMinutes),
          ...Object.values(row.byStatus),
        ]),
      ]);
    case 'overdue': {
      const today = workspaceToday(storage, ctx.clock());
      return toCsv([
        ['Key', 'Title', 'Assignee', 'Due', 'Days overdue'],
        ...bundle.overdue.map((i) => [
          i.key,
          i.title,
          member(i.assigneeId),
          i.dueDate,
          daysBetween(i.dueDate!, today),
        ]),
      ]);
    }
    case 'velocity':
      return toCsv([
        [
          'Sprint',
          'Completed on',
          'Committed points',
          'Completed points',
          'Committed issues',
          'Completed issues',
        ],
        ...bundle.velocity.map((v) => [
          v.name,
          v.completedAt.slice(0, 10),
          v.committedPoints,
          v.completedPoints,
          v.committedIssues,
          v.completedIssues,
        ]),
      ]);
    case 'time':
      return toCsv([
        ['Date', 'Member', 'Issue', 'Title', 'Project', 'Hours', 'Note'],
        ...listWorklogs(ctx, { from: bundle.from, to: bundle.to, projectId: query.projectId }).map((w) => [
          w.date,
          member(w.memberId),
          w.issueKey,
          w.issueTitle,
          project(w.projectId),
          hours(w.minutes),
          w.note,
        ]),
      ]);
  }
}
