import {
  ACTIVE_STATUSES,
  ISSUE_STATUSES,
  PRIORITIES,
  addDays,
  isOverdue,
  startOfWeek,
  todayIn,
  type CalendarItem,
  type CountBy,
  type Issue,
  type IssueStatus,
  type PersonalDashboard,
  type Project,
  type ReportsBundle,
  type TeamDashboard,
  type TimeReport,
  type WorkloadRow,
  type Worklog,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import { listActivity } from '../activity/activity.service';
import { toIssueSummary } from '../issues/issues.queries';
import { filterWorklogs, type WorklogFilter } from '../issues/worklogs.service';
import { getWorkspace, workspaceToday } from '../settings/settings.service';
import { toSprintView, velocity } from '../sprints/sprints.service';

const DAY = 86_400_000;

/** Work in projects that are not archived. Epics are containers, so they are left out of every count. */
function liveWork(ctx: AppContext, projectId?: string) {
  const projects = ctx.storage
    .all('projects')
    .filter((p) => (projectId ? p.id === projectId : p.status !== 'ARCHIVED'));
  const ids = new Set(projects.map((p) => p.id));
  const issues = ctx.storage.all('issues').filter((i) => ids.has(i.projectId) && i.type !== 'EPIC');
  return { projects, issues };
}

const countBy = <K extends string>(keys: readonly K[], values: K[]): CountBy<K>[] =>
  keys.map((key) => ({ key, count: values.filter((v) => v === key).length }));
const byDueDate = (a: Issue, b: Issue) => a.dueDate!.localeCompare(b.dueDate!) || a.rank - b.rank;

function workload(ctx: AppContext, issues: Issue[]): WorkloadRow[] {
  const rows = new Map<string | null, WorkloadRow>();
  const row = (memberId: string | null) => {
    let found = rows.get(memberId);
    if (!found) {
      const byStatus = Object.fromEntries(ISSUE_STATUSES.map((s) => [s, 0])) as Record<IssueStatus, number>;
      rows.set(memberId, (found = { memberId, byStatus, open: 0, estimateMinutes: 0 }));
    }
    return found;
  };
  for (const member of ctx.storage.all('members')) if (member.status === 'ACTIVE') row(member.id);
  for (const issue of issues) {
    const target = row(issue.assigneeId);
    target.byStatus[issue.status]++;
    if (issue.status === 'DONE') continue;
    target.open++;
    target.estimateMinutes += issue.estimateMinutes ?? 0;
  }
  return [...rows.values()].sort(
    (a, b) => Number(a.memberId === null) - Number(b.memberId === null) || b.open - a.open,
  );
}

export function personalDashboard(ctx: AppContext, memberId: string): PersonalDashboard {
  const { storage } = ctx;
  const today = workspaceToday(storage, ctx.clock());
  const { timezone, weekStartsOn } = getWorkspace(storage);
  const weekStart = startOfWeek(today, weekStartsOn);
  const mine = liveWork(ctx).issues.filter((i) => i.assigneeId === memberId);
  const open = mine.filter((i) => i.status !== 'DONE');
  const urgency = (i: Issue) => (isOverdue(i, today) ? 0 : ACTIVE_STATUSES.includes(i.status) ? 1 : 2);
  return {
    counts: {
      open: open.length,
      inProgress: open.filter((i) => ACTIVE_STATUSES.includes(i.status)).length,
      overdue: open.filter((i) => isOverdue(i, today)).length,
      completedThisWeek: mine.filter(
        (i) => i.completedAt && todayIn(timezone, new Date(i.completedAt)) >= weekStart,
      ).length,
    },
    assigned: open
      .sort(
        (a, b) =>
          urgency(a) - urgency(b) ||
          PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
          a.rank - b.rank,
      )
      .slice(0, 12)
      .map((i) => toIssueSummary(ctx, i)),
    upcoming: open
      .filter((i) => i.dueDate && i.dueDate >= today && i.dueDate <= addDays(today, 14))
      .sort(byDueDate)
      .slice(0, 8)
      .map((i) => toIssueSummary(ctx, i)),
    loggedThisWeek: filterWorklogs(ctx, { memberId, from: weekStart }).reduce((s, w) => s + w.minutes, 0),
    recentActivity: listActivity(storage, { limit: 12 }).slice(0, 12),
  };
}

export function teamDashboard(ctx: AppContext): TeamDashboard {
  const { storage } = ctx;
  const today = workspaceToday(storage, ctx.clock());
  const { projects, issues } = liveWork(ctx);
  const open = issues.filter((i) => i.status !== 'DONE');
  const live = new Set(projects.map((p) => p.id));
  return {
    totals: {
      projects: projects.length,
      issues: issues.length,
      open: open.length,
      inProgress: open.filter((i) => ACTIVE_STATUSES.includes(i.status)).length,
      completed: issues.length - open.length,
      overdue: open.filter((i) => isOverdue(i, today)).length,
    },
    byPriority: countBy(
      PRIORITIES,
      open.map((i) => i.priority),
    ),
    byStatus: countBy(
      ISSUE_STATUSES,
      issues.map((i) => i.status),
    ),
    workload: workload(ctx, issues),
    activeSprints: storage
      .all('sprints')
      .filter((s) => s.status === 'ACTIVE' && live.has(s.projectId))
      .map((s) => toSprintView(storage, s)),
    upcoming: open
      .filter((i) => i.dueDate && i.dueDate <= addDays(today, 14))
      .sort(byDueDate)
      .slice(0, 8)
      .map((i) => toIssueSummary(ctx, i)),
    recentActivity: listActivity(storage, { limit: 12 }).slice(0, 12),
  };
}

export function calendar(
  ctx: AppContext,
  range: { from: string; to: string; projectId?: string | undefined },
): CalendarItem[] {
  const today = workspaceToday(ctx.storage, ctx.clock());
  const projects = new Map<string, Project>(
    ctx.storage
      .all('projects')
      .filter((p) => (range.projectId ? p.id === range.projectId : p.status !== 'ARCHIVED'))
      .map((p) => [p.id, p]),
  );
  const within = (date: string | null) => date !== null && date >= range.from && date <= range.to;
  const items: CalendarItem[] = [];
  for (const project of projects.values())
    if (within(project.endDate))
      items.push({
        id: project.id,
        kind: 'PROJECT_END',
        title: `${project.name} ends`,
        date: project.endDate!,
        endDate: null,
        projectId: project.id,
        link: `/projects/${project.key}`,
        overdue: project.endDate! < today && project.status !== 'COMPLETED',
        done: project.status === 'COMPLETED',
        issueKey: null,
      });
  for (const sprint of ctx.storage.all('sprints')) {
    const { startDate, endDate } = sprint;
    if (!projects.has(sprint.projectId) || !startDate || !endDate) continue;
    if (startDate > range.to || endDate < range.from) continue;
    items.push({
      id: sprint.id,
      kind: 'SPRINT',
      title: sprint.name,
      date: startDate,
      endDate,
      projectId: sprint.projectId,
      link: `/sprints/${sprint.id}`,
      overdue: sprint.status === 'ACTIVE' && endDate < today,
      done: sprint.status === 'COMPLETED',
      issueKey: null,
    });
  }
  for (const issue of ctx.storage.all('issues'))
    if (projects.has(issue.projectId) && within(issue.dueDate))
      items.push({
        id: issue.id,
        kind: 'ISSUE_DUE',
        title: issue.title,
        date: issue.dueDate!,
        endDate: null,
        projectId: issue.projectId,
        link: `/issues/${issue.key}`,
        overdue: isOverdue(issue, today),
        done: issue.status === 'DONE',
        issueKey: issue.key,
      });
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

function totals<K extends string>(logs: Worklog[], key: (w: Worklog) => K): [K, number][] {
  const sums = new Map<K, number>();
  for (const w of logs) sums.set(key(w), (sums.get(key(w)) ?? 0) + w.minutes);
  return [...sums];
}

export function timeReport(ctx: AppContext, filter: WorklogFilter): TimeReport {
  const logs = filterWorklogs(ctx, filter);
  const descending = (a: { minutes: number }, b: { minutes: number }) => b.minutes - a.minutes;
  return {
    totalMinutes: logs.reduce((sum, w) => sum + w.minutes, 0),
    byMember: totals(logs, (w) => w.memberId)
      .map(([memberId, minutes]) => ({ memberId, minutes }))
      .sort(descending),
    byProject: totals(logs, (w) => w.projectId)
      .map(([projectId, minutes]) => ({ projectId, minutes }))
      .sort(descending),
    byDay: totals(logs, (w) => w.date)
      .map(([date, minutes]) => ({ date, minutes }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export function reports(
  ctx: AppContext,
  query: { from?: string | undefined; to?: string | undefined; projectId?: string | undefined },
): ReportsBundle {
  const { storage } = ctx;
  const { timezone, weekStartsOn } = getWorkspace(storage);
  const today = workspaceToday(storage, ctx.clock());
  const to = query.to ?? today;
  const from = query.from ?? addDays(to, -55);
  const { projects, issues } = liveWork(ctx, query.projectId);
  const open = issues.filter((i) => i.status !== 'DONE');
  const day = (at: string) => todayIn(timezone, new Date(at));
  const inRange = (at: string | null) => at !== null && day(at) >= from && day(at) <= to;
  const created = issues.filter((i) => inRange(i.createdAt));
  const completed = issues.filter((i) => inRange(i.completedAt));

  const weeks = new Map<string, { created: number; completed: number }>();
  for (let week = startOfWeek(from, weekStartsOn); week <= to; week = addDays(week, 7))
    weeks.set(week, { created: 0, completed: 0 });
  for (const i of created) weeks.get(startOfWeek(day(i.createdAt), weekStartsOn))!.created++;
  for (const i of completed) weeks.get(startOfWeek(day(i.completedAt!), weekStartsOn))!.completed++;
  const cycleDays = completed.map((i) => (Date.parse(i.completedAt!) - Date.parse(i.createdAt)) / DAY);

  const logged = new Map(totals(storage.all('worklogs'), (w) => w.projectId));
  return {
    from,
    to,
    projects: projects
      .map((project) => {
        const own = issues.filter((i) => i.projectId === project.id);
        return {
          projectId: project.id,
          total: own.length,
          done: own.filter((i) => i.status === 'DONE').length,
          overdue: own.filter((i) => isOverdue(i, today)).length,
          estimateMinutes: own.reduce((sum, i) => sum + (i.estimateMinutes ?? 0), 0),
          loggedMinutes: logged.get(project.id) ?? 0,
        };
      })
      .sort((a, b) => b.total - a.total),
    byStatus: countBy(
      ISSUE_STATUSES,
      issues.map((i) => i.status),
    ),
    byPriority: countBy(
      PRIORITIES,
      open.map((i) => i.priority),
    ),
    byAssignee: workload(ctx, issues),
    throughput: [...weeks].map(([weekStart, counts]) => ({ weekStart, ...counts })),
    completion: {
      created: created.length,
      completed: completed.length,
      rate: issues.length ? (issues.length - open.length) / issues.length : 0,
      averageCycleDays: cycleDays.length
        ? Math.round((cycleDays.reduce((a, b) => a + b, 0) / cycleDays.length) * 10) / 10
        : null,
    },
    overdue: open
      .filter((i) => isOverdue(i, today))
      .sort(byDueDate)
      .map((i) => toIssueSummary(ctx, i)),
    velocity: velocity(ctx, query.projectId),
    time: timeReport(ctx, { from, to, projectId: query.projectId }),
  };
}
