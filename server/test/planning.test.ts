import {
  textDoc,
  type BurndownReport,
  type CalendarItem,
  type IssueDetail,
  type PersonalDashboard,
  type ProjectView,
  type ReportsBundle,
  type SearchResult,
  type SprintView,
  type TeamDashboard,
} from '@worknest/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { toCsv } from '../src/modules/reports/csv';
import { createTestApp, type Client, type TestApp } from './helpers';

const DAY = 86_400_000;
const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

describe('sprints, dashboards and reports', () => {
  let app: TestApp;
  let owner: Client;
  let ana: Client;
  let project: ProjectView;
  beforeEach(async () => {
    app = await createTestApp();
    owner = await app.owner();
    ana = await app.member(owner, 'Ana');
    project = (await owner.post('/projects', { key: 'WORK', name: 'Worknest', endDate: '2026-06-30' })).body;
  });
  const advance = (days: number) => (app.time.now = new Date(app.time.now.getTime() + days * DAY));
  const create = async (body: object = {}) => {
    const res = await owner.post('/issues', { projectId: project.id, type: 'TASK', title: 'Task', ...body });
    if (res.status !== 201) throw new Error(res.text);
    return res.body as IssueDetail;
  };
  const sprint = async (name = 'Sprint 1') =>
    (await owner.post('/sprints', { projectId: project.id, name })).body as SprintView;
  const move = (issue: { id: string }, status: string) =>
    owner.patch(`/issues/${issue.id}/status`, { status }).expect(200);

  it('runs a sprint from planning to carryover', async () => {
    const first = await sprint();
    const next = await sprint('Sprint 2');
    const dates = { startDate: '2026-06-17', endDate: '2026-06-21' };
    expect(code(await owner.patch(`/sprints/${first.id}/start`, dates))).toBe('SPRINT_EMPTY');

    const [a, b, c, late] = [
      await create({ storyPoints: 3 }),
      await create({ storyPoints: 5 }),
      await create({ storyPoints: 2 }),
      await create({ storyPoints: 1 }),
    ];
    const plan = { issueIds: [a.id, b.id, c.id], sprintId: first.id };
    expect((await owner.post('/sprints/plan', plan)).body).toHaveLength(3);
    const started = await owner.patch(`/sprints/${first.id}/start`, dates);
    expect(started.body).toMatchObject({ status: 'ACTIVE', totals: { issues: 3, points: 10 } });

    await owner.post('/sprints/plan', { issueIds: [late.id], sprintId: next.id });
    expect(code(await owner.patch(`/sprints/${next.id}/start`, dates))).toBe('SPRINT_ACTIVE');
    expect(code(await owner.delete('/projects/WORK'))).toBe('SPRINT_ACTIVE');

    advance(1);
    await move(a, 'DONE');
    advance(1);
    await owner.post('/sprints/plan', { issueIds: [late.id], sprintId: first.id });
    const burndown = (await owner.get(`/sprints/${first.id}/burndown`)).body as BurndownReport;
    expect(burndown.points).toEqual([
      { date: '2026-06-17', scope: 10, remaining: 10, ideal: 10 },
      { date: '2026-06-18', scope: 10, remaining: 7, ideal: 7.5 },
      { date: '2026-06-19', scope: 11, remaining: 8, ideal: 5 },
      { date: '2026-06-20', scope: 11, remaining: null, ideal: 2.5 },
      { date: '2026-06-21', scope: 11, remaining: null, ideal: 0 },
    ]);
    await move(c, 'DONE');

    const done = await owner.patch(`/sprints/${first.id}/complete`, { moveUnfinishedTo: next.id });
    expect(done.body).toMatchObject({
      status: 'COMPLETED',
      totals: { issues: 4, done: 2, donePoints: 5 },
      result: {
        committedPoints: 10,
        completedPoints: 5,
        committedIssues: 3,
        completedIssues: 2,
        carriedOverTo: next.id,
      },
    });
    const carried = (await owner.get(`/issues?sprintId=${next.id}`)).body as IssueDetail[];
    expect(carried.map((i) => i.id).sort()).toEqual([b.id, late.id].sort());
    const plan2 = { issueIds: [b.id], sprintId: first.id };
    expect(code(await owner.post('/sprints/plan', plan2))).toBe('SPRINT_COMPLETED');
    const types = app.storage.get('notifications', ana.id)!.items.map((n) => n.type);
    expect(types.slice(0, 2)).toEqual(['SPRINT_COMPLETED', 'SPRINT_STARTED']);

    const bundle = (await owner.get('/reports')).body as ReportsBundle;
    expect(bundle.velocity).toMatchObject([{ name: 'Sprint 1', committedPoints: 10, completedPoints: 5 }]);
    // The frozen chart does not change when an issue is edited later.
    await owner.put(`/issues/${a.id}`, { storyPoints: 50, version: 3 });
    expect((await owner.get(`/sprints/${first.id}/burndown`)).body.points[0].scope).toBe(10);
  });

  it('lets a reopened issue leave a completed sprint', async () => {
    const [first, next] = [await sprint(), await sprint('Sprint 2')];
    const issue = await create({ sprintId: first.id });
    await owner.patch(`/sprints/${first.id}/start`, { startDate: '2026-06-17', endDate: '2026-06-20' });
    await move(issue, 'DONE');
    await owner.patch(`/sprints/${first.id}/complete`, { moveUnfinishedTo: null }).expect(200);
    await move(issue, 'TO_DO');
    await owner.post('/sprints/plan', { issueIds: [issue.id], sprintId: next.id }).expect(200);
  });

  it('plans issues at a chosen position and starts them as to do', async () => {
    const next = await sprint();
    const [a, b, c, d] = [await create(), await create(), await create(), await create()];
    const order = async () => ((await owner.get('/issues?sort=rank')).body as IssueDetail[]).map((i) => i.id);
    await owner.post('/sprints/plan', { issueIds: [a.id, b.id], sprintId: next.id }).expect(200);
    const plan = { issueIds: [d.id, c.id], sprintId: next.id, beforeId: a.id, afterId: b.id };
    const placed = (await owner.post('/sprints/plan', plan).expect(200)).body as IssueDetail[];
    expect(placed.map((i) => i.status)).toEqual(['TO_DO', 'TO_DO']);
    expect(await order()).toEqual([a.id, d.id, c.id, b.id]);

    const back = { issueIds: [b.id], sprintId: null, beforeId: null, afterId: a.id };
    const [returned] = (await owner.post('/sprints/plan', back)).body as IssueDetail[];
    expect(returned).toMatchObject({ status: 'BACKLOG', sprintId: null });
    expect(await order()).toEqual([b.id, a.id, d.id, c.id]);
  });

  it('honours the sprint management setting', async () => {
    await ana.post('/sprints', { projectId: project.id, name: 'Hers' }).expect(201);
    await owner.patch('/settings/config', { membersManageSprints: false }).expect(200);
    expect(code(await ana.post('/sprints', { projectId: project.id, name: 'No' }))).toBe('FORBIDDEN');
    expect(
      code(
        await owner.post('/issues', {
          projectId: project.id,
          type: 'EPIC',
          title: 'E',
          sprintId: (await sprint()).id,
        }),
      ),
    ).toBe('NOT_PLANNABLE');
  });

  it('summarizes work on the dashboards', async () => {
    await create({ type: 'EPIC', title: 'Not counted' });
    const a = await create({
      assigneeId: ana.id,
      priority: 'HIGH',
      dueDate: '2026-06-10',
      estimateMinutes: 60,
    });
    const b = await create({ assigneeId: ana.id, dueDate: '2026-06-20' });
    await create({ status: 'DONE' });
    await move(a, 'IN_REVIEW');
    await ana.post(`/issues/${b.id}/worklogs`, { minutes: 30, date: '2026-06-16' });
    const mine = (await ana.get('/dashboard/personal')).body as PersonalDashboard;
    expect(mine.counts).toEqual({ open: 2, inProgress: 1, overdue: 1, completedThisWeek: 0 });
    expect(mine.assigned.map((i) => i.id)).toEqual([a.id, b.id]);
    expect(mine.upcoming.map((i) => i.id)).toEqual([b.id]);
    expect(mine.loggedThisWeek).toBe(30);
    const team = (await owner.get('/dashboard/team')).body as TeamDashboard;
    expect(team.totals).toEqual({ projects: 1, issues: 3, open: 2, inProgress: 1, completed: 1, overdue: 1 });
    expect(team.byPriority.find((p) => p.key === 'HIGH')!.count).toBe(1);
    expect(team.workload[0]).toMatchObject({ memberId: ana.id, open: 2, estimateMinutes: 60 });
    await owner.delete('/projects/WORK').expect(200);
    expect(((await owner.get('/dashboard/team')).body as TeamDashboard).totals.issues).toBe(0);
  });

  it('puts deadlines and sprints on the calendar', async () => {
    const s = await sprint();
    await owner.put(`/sprints/${s.id}`, { startDate: '2026-05-25', endDate: '2026-06-05', version: 1 });
    await create({ title: 'Late', dueDate: '2026-06-10' });
    await create({ dueDate: '2026-07-01' });
    const items = (await owner.get('/calendar?from=2026-06-01&to=2026-06-30')).body as CalendarItem[];
    expect(items.map((i) => [i.kind, i.overdue])).toEqual([
      ['SPRINT', false],
      ['ISSUE_DUE', true],
      ['PROJECT_END', false],
    ]);
    expect((await owner.get('/calendar?from=2026-01-01&to=2026-12-31')).status).toBe(400);
    expect((await owner.get('/calendar')).status).toBe(400);
  });

  it('reports throughput, completion and time', async () => {
    const a = await create({ assigneeId: ana.id, estimateMinutes: 120 });
    await create({ dueDate: '2026-06-16' });
    await ana.post(`/issues/${a.id}/worklogs`, { minutes: 90, date: '2026-06-17', note: '=cmd()' });
    advance(2);
    await move(a, 'DONE');
    const bundle = (await ana.get('/reports?from=2026-06-08&to=2026-06-21')).body as ReportsBundle;
    expect(bundle.throughput).toEqual([
      { weekStart: '2026-06-08', created: 0, completed: 0 },
      { weekStart: '2026-06-15', created: 2, completed: 1 },
    ]);
    expect(bundle.completion).toEqual({ created: 2, completed: 1, rate: 0.5, averageCycleDays: 2 });
    expect(bundle.overdue).toHaveLength(1);
    expect(bundle.time).toMatchObject({ totalMinutes: 90, byMember: [{ memberId: ana.id, minutes: 90 }] });

    const csv = await ana.get('/reports/export.csv?report=time');
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text).toContain(`"2026-06-17","Ana","WORK-001","Task","Worknest",1.5,"'=cmd()"`);
    for (const report of ['projects', 'issues', 'workload', 'overdue', 'velocity'])
      await ana.get(`/reports/export.csv?report=${report}`).expect(200);
    expect((await ana.get('/reports/export.csv?report=secrets')).status).toBe(400);
  });

  it('searches projects, issues, rich text, labels, comments and people', async () => {
    const a = await create({
      title: 'Export button',
      description: textDoc('Creates a spreadsheet'),
      labels: ['finance'],
    });
    await owner.post(`/issues/${a.id}/comments`, { body: textDoc('Use the quarterly numbers') });
    const find = async (q: string) =>
      ((await ana.get(`/search?q=${encodeURIComponent(q)}`)).body as SearchResult[]).map(
        (r) => `${r.kind}:${r.subtitle}`,
      );
    expect(await find('work-001')).toEqual(['ISSUE:WORK-001']);
    expect(await find('export BUTTON')).toEqual(['ISSUE:WORK-001']);
    expect(await find('spreadsheet')).toEqual(['ISSUE:WORK-001']);
    expect(await find('finance')).toEqual(['ISSUE:WORK-001']);
    expect(await find('quarterly')).toEqual(['COMMENT:Olivia Owner on WORK-001']);
    expect(await find('ana@')).toEqual(['MEMBER:ana@example.com']);
    expect((await find('worknest'))[0]).toBe('PROJECT:WORK');
    expect(await find('nothing here')).toEqual([]);
  });
});

describe('CSV', () => {
  it('escapes quotes and formulas', () => {
    expect(toCsv([['a "b"', '+1', -5, null]])).toBe(String.fromCharCode(0xfeff) + `"a ""b""","'+1",-5,\r\n`);
  });
});
