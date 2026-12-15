import type {
  BulkDeleteResult,
  BulkUpdateResult,
  IssueDetail,
  ProjectView,
  RestoredMany,
} from '@worknest/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type Client, type TestApp } from './helpers';

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

describe('changing many issues at once', () => {
  let app: TestApp;
  let owner: Client;
  let ana: Client;
  let project: ProjectView;
  beforeEach(async () => {
    app = await createTestApp();
    owner = await app.owner();
    ana = await app.member(owner, 'Ana');
    project = (await owner.post('/projects', { key: 'work', name: 'Work' })).body;
  });
  const create = async (body: object = {}, by = owner): Promise<IssueDetail> =>
    (await by.post('/issues', { projectId: project.id, type: 'TASK', title: 'Do it', ...body }).expect(201))
      .body;
  const get = async (id: string): Promise<IssueDetail> => (await owner.get(`/issues/${id}`)).body;
  const change = async (issues: { id: string }[], patch: object, by = owner): Promise<BulkUpdateResult> =>
    (await by.post('/issues/bulk', { issueIds: issues.map((i) => i.id), change: patch }).expect(200)).body;
  const remove = async (issues: { id: string }[], by = owner): Promise<BulkDeleteResult> =>
    (await by.post('/issues/bulk-delete', { issueIds: issues.map((i) => i.id) }).expect(200)).body;
  const inbox = async (client: Client) =>
    (await client.get('/notifications')).body.items as {
      type: string;
      title: string;
      detail: string;
      link: string;
    }[];

  it('changes all fields in one save and keeps other labels', async () => {
    const epic = await create({ type: 'EPIC' });
    const sprint = (await owner.post('/sprints', { projectId: project.id, name: 'One' })).body;
    const a = await create({ labels: ['old', 'mine'] });
    const b = await create({ labels: ['other'], status: 'IN_PROGRESS' });
    await app.storage.settled();
    app.driver.calls.length = 0;
    const result = await change([a, b, a], {
      priority: 'HIGH',
      assigneeId: ana.id,
      epicId: epic.id,
      sprintId: sprint.id,
      addLabels: ['new'],
      removeLabels: ['old'],
    });
    expect(result).toEqual({ changed: 2, skipped: [] });
    await app.storage.settled();
    const journals = app.driver.calls.filter((c) => c.operation === 'put' && c.target.includes('journal'));
    expect(journals).toHaveLength(1);

    const common = { priority: 'HIGH', assigneeId: ana.id, parentId: epic.id, sprintId: sprint.id };
    expect(await get(a.id)).toMatchObject({ ...common, status: 'TO_DO', labels: ['mine', 'new'] });
    expect(await get(b.id)).toMatchObject({ ...common, status: 'IN_PROGRESS', labels: ['other', 'new'] });
    await app.restart();
    expect(await get(a.id)).toMatchObject(common);
  });

  it('tells each person once', async () => {
    const issues = [await create(), await create(), await create()];
    await change(issues, { assigneeId: ana.id });
    const keys = issues.map((i) => i.key).join(', ');
    expect((await inbox(ana)).filter((n) => n.type === 'ISSUE_ASSIGNED')).toMatchObject([
      { title: 'Olivia Owner assigned 3 issues to you', detail: keys, link: '/my-issues' },
    ]);
    await change(issues, { status: 'DONE' }, ana);
    expect((await inbox(owner)).filter((n) => n.type === 'STATUS_CHANGED')).toMatchObject([
      { title: '3 issues moved to Done', link: '/projects/WORK?tab=issues' },
    ]);
    // Their own actions are no news to them.
    expect((await inbox(ana)).filter((n) => n.type === 'STATUS_CHANGED')).toHaveLength(0);
    await change([issues[0]!], { status: 'TO_DO' });
    expect((await inbox(ana))[0]).toMatchObject({
      title: 'WORK-001 moved to To do',
      detail: 'Do it',
      link: '/issues/WORK-001',
    });
  });

  it('skips what the rules forbid, says why, and changes the rest', async () => {
    const epic = await create({ type: 'EPIC' });
    const task = await create();
    const sub = await create({ type: 'SUBTASK', parentId: task.id });
    const toEpic = await change([task, sub, epic, { id: 'iss_gone' }], { epicId: epic.id });
    expect(toEpic.changed).toBe(1);
    expect(toEpic.skipped).toEqual([
      { issueId: sub.id, key: sub.key, reason: 'Subtasks belong to the epic of their parent' },
      { issueId: epic.id, key: epic.key, reason: 'An epic cannot be part of an epic' },
      { issueId: 'iss_gone', key: null, reason: 'Issue not found' },
    ]);

    const config = (await owner.get('/settings')).body.config;
    const all = config.statusLabels as Record<string, string>;
    const transitions = Object.fromEntries(
      Object.keys(all).map((s) => [s, Object.keys(all).filter((t) => t !== s)]),
    );
    transitions.BACKLOG = ['TO_DO'];
    await owner.patch('/settings/config', { transitions }).expect(200);
    const started = await create({ status: 'TO_DO' });
    const workflow = await change([task, started], { status: 'DONE' });
    expect(workflow).toMatchObject({ changed: 1, skipped: [{ key: task.key }] });
    expect(workflow.skipped[0]!.reason).toContain('workflow does not allow');
    expect((await get(task.id)).status).toBe('BACKLOG');
  });

  it('leaves no trace of a change that fails halfway', async () => {
    // Completed sprints refuse new issues only after the issue itself was prepared.
    const sprint = (await owner.post('/sprints', { projectId: project.id, name: 'One' })).body;
    const first = await create({ sprintId: sprint.id });
    const dates = { startDate: '2026-06-17', endDate: '2026-06-30' };
    await owner.patch(`/sprints/${sprint.id}/start`, dates).expect(200);
    await owner.patch(`/sprints/${sprint.id}/complete`, { moveUnfinishedTo: null }).expect(200);
    const result = await change([first], { sprintId: sprint.id, priority: 'HIGH' });
    expect(result).toMatchObject({
      changed: 0,
      skipped: [{ reason: 'One is completed and can no longer change' }],
    });
    expect(await get(first.id)).toMatchObject({ sprintId: null, priority: 'NONE' });
    expect((await inbox(ana)).filter((n) => n.type === 'STATUS_CHANGED')).toHaveLength(0);
  });

  it('deletes what someone may delete, and brings all of it back together', async () => {
    const epic = await create({ type: 'EPIC' }, ana);
    const story = await create({ type: 'STORY', parentId: epic.id }, ana);
    const sub = await create({ type: 'SUBTASK', parentId: story.id }, ana);
    const other = await create({}, ana);
    const lone = await create({ type: 'SUBTASK', parentId: (await create()).id }, ana);
    const foreign = await create();
    await ana.post(`/issues/${other.id}/links`, { type: 'BLOCKS', issueId: story.id }).expect(201);

    const { deleted, skipped } = await remove([epic, sub, other, story, lone, foreign], ana);
    expect(skipped).toMatchObject([{ key: foreign.key }]);
    // The subtask left with its story and needs no entry of its own.
    expect(deleted.map((d) => d.issue.key).sort()).toEqual(
      [epic, story, other, lone].map((i) => i.key).sort(),
    );
    expect((await owner.get(`/issues/${sub.id}`)).status).toBe(404);
    expect((await owner.get(`/issues/${foreign.id}`)).status).toBe(200);

    const ids = deleted.map((d) => d.id);
    const back = (await ana.post('/trash/restore', { ids: [...ids, 'trs_gone'] }).expect(200))
      .body as RestoredMany;
    expect(back.restored.map((r) => r.notes)).toEqual([[], [], [], []]);
    expect(back.skipped).toMatchObject([{ key: null }]);
    expect((await get(story.id)).parent?.key).toBe(epic.key);
    expect((await get(sub.id)).parent?.key).toBe(story.key);
    expect((await get(other.id)).relations).toMatchObject([{ issue: { key: story.key } }]);
    expect((await owner.get('/trash')).body).toEqual([]);
  });

  it('checks the request', async () => {
    const issue = await create();
    const send = (body: object) => owner.post('/issues/bulk', body);
    expect(code(await send({ issueIds: [issue.id], change: {} }))).toBe('VALIDATION_FAILED');
    expect(code(await send({ issueIds: [], change: { status: 'DONE' } }))).toBe('VALIDATION_FAILED');
    const many = Array.from({ length: 201 }, (_, i) => `iss_${i}`);
    expect(code(await send({ issueIds: many, change: { status: 'DONE' } }))).toBe('VALIDATION_FAILED');
    expect(code(await owner.post('/issues/bulk-delete', { issueIds: many }))).toBe('VALIDATION_FAILED');
    expect(
      (await app.anonymous().post('/issues/bulk', { issueIds: [issue.id], change: { status: 'DONE' } }))
        .status,
    ).toBe(401);
  });
});
