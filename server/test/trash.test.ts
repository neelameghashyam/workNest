import { textDoc, type IssueDetail, type RestoredIssue, type TrashItem } from '@worknest/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { purgeExpiredTrash } from '../src/modules/issues/trash.service';
import { createTestApp, type Client, type TestApp } from './helpers';

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const DAY = 86_400_000;

describe('trash', () => {
  let app: TestApp;
  let owner: Client;
  let ana: Client;
  let projectId: string;
  beforeEach(async () => {
    app = await createTestApp();
    owner = await app.owner();
    ana = await app.member(owner, 'Ana');
    projectId = (await owner.post('/projects', { key: 'WORK', name: 'Worknest' })).body.id as string;
  });
  const create = async (body: object = {}, by = owner) => {
    const res = await by.post('/issues', { projectId, type: 'TASK', title: 'Do it', ...body });
    if (res.status !== 201) throw new Error(res.text);
    return res.body as IssueDetail;
  };
  const detail = async (id: string) => (await owner.get(`/issues/${id}`)).body as IssueDetail;
  const remove = async (id: string, by = owner) => (await by.delete(`/issues/${id}`)).body as TrashItem;
  const restore = (item: TrashItem, by = owner) => by.post(`/trash/${item.id}/restore`);
  const list = async () => (await owner.get('/trash')).body as TrashItem[];
  const pass = (days: number) => (app.time.now = new Date(app.time.now.getTime() + days * DAY));

  it('brings an issue back with everything that belonged to it', async () => {
    const epic = await create({ type: 'EPIC' });
    const story = await create({
      type: 'STORY',
      parentId: epic.id,
      title: 'Story',
      description: textDoc('x'),
    });
    const sub = await create({ type: 'SUBTASK', parentId: story.id });
    const other = await create();
    await owner.post(`/issues/${other.id}/links`, { type: 'BLOCKS', issueId: story.id });
    await owner.post(`/issues/${story.id}/links`, { type: 'RELATES_TO', issueId: epic.id });
    await owner.post(`/issues/${sub.id}/comments`, { body: textDoc('hi') });
    await owner.post(`/issues/${sub.id}/worklogs`, { minutes: 5, date: '2026-06-17' });
    const file = await owner
      .post('/attachments')
      .field('issueId', story.id)
      .attach('file', Buffer.from('notes'), 'notes.txt');
    const before = [await detail(story.id), await detail(sub.id), await detail(other.id)];

    const item = await remove(story.id);
    expect(item).toMatchObject({ subtasks: 1, comments: 1, attachments: 1, issue: { key: story.key } });
    expect((await owner.get(`/issues/${sub.id}`)).status).toBe(404);
    expect((await detail(other.id)).relations).toEqual([]);
    await app.restart();
    expect(await list()).toEqual([item]);

    const { issue, notes } = (await restore(item)).body as RestoredIssue;
    expect(issue.key).toBe(story.key);
    expect(notes).toEqual([]);
    expect(await list()).toEqual([]);
    const strip = ({ version: _v, updatedAt: _u, ...rest }: IssueDetail) => rest;
    const after = [await detail(story.id), await detail(sub.id), await detail(other.id)];
    expect(after.map(strip)).toEqual(before.map(strip));
    expect(app.storage.all('comments')).toHaveLength(1);
    expect(app.storage.all('worklogs')).toHaveLength(1);
    const content = await owner.get(`/attachments/${file.body.id}/content`);
    expect(content.text).toBe('notes');
    expect(code(await restore(item))).toBe('NOT_FOUND');
  });

  it('gives an epic its issues back, unless they found another one', async () => {
    const epic = await create({ type: 'EPIC' });
    const next = await create({ type: 'EPIC' });
    const a = await create({ parentId: epic.id });
    const b = await create({ parentId: epic.id });
    const item = await remove(epic.id);
    await owner.put(`/issues/${b.id}`, { parentId: next.id, version: 2 }).expect(200);
    await restore(item).expect(200);
    expect((await detail(a.id)).parentId).toBe(epic.id);
    expect((await detail(b.id)).parentId).toBe(next.id);
  });

  it('copes with a workspace that moved on', async () => {
    const epic = await create({ type: 'EPIC' });
    const linked = await create();
    const sprint = (await owner.post('/sprints', { projectId, name: 'Sprint 1' })).body as { id: string };
    const body = { parentId: epic.id, sprintId: sprint.id, assigneeId: ana.id };
    const task = await create(body);
    await create({ sprintId: sprint.id });
    await owner.post(`/issues/${task.id}/links`, { type: 'BLOCKS', issueId: linked.id });
    await owner
      .patch(`/sprints/${sprint.id}/start`, { startDate: '2026-06-17', endDate: '2026-06-30' })
      .expect(200);

    const item = await remove(task.id);
    await remove(epic.id);
    await remove(linked.id);
    await owner.patch(`/sprints/${sprint.id}/complete`, { moveUnfinishedTo: null }).expect(200);
    await owner.delete(`/team/members/${ana.id}`);
    const res = (await restore(item)).body as RestoredIssue;
    expect(res.notes).toHaveLength(4);
    expect(await detail(task.id)).toMatchObject({
      parentId: null,
      sprintId: null,
      assigneeId: null,
      links: [],
    });
  });

  it('restores subtasks only together with or after their parent', async () => {
    const story = await create({ type: 'STORY' });
    const sub = await create({ type: 'SUBTASK', parentId: story.id });
    const subItem = await remove(sub.id);
    const storyItem = await remove(story.id);
    expect(code(await restore(subItem))).toBe('PARENT_IN_TRASH');
    await owner.delete(`/trash/${storyItem.id}`).expect(204);
    await restore(subItem).expect(200);
    expect(await detail(sub.id)).toMatchObject({ type: 'TASK', parentId: null });
  });

  it('checks permissions and archived projects', async () => {
    const mine = await remove((await create()).id);
    const hers = await remove((await create({}, ana)).id, ana);
    expect(code(await restore(mine, ana))).toBe('FORBIDDEN');
    expect(code(await ana.delete(`/trash/${hers.id}`))).toBe('FORBIDDEN');
    await restore(hers, ana).expect(200);
    await owner.delete('/projects/WORK').expect(200);
    expect(code(await restore(mine))).toBe('PROJECT_ARCHIVED');
    expect((await app.anonymous().get('/trash')).status).toBe(401);
  });

  it('empties itself after 30 days, including the files', async () => {
    const old = await create();
    await owner.post('/attachments').field('issueId', old.id).attach('file', Buffer.from('x'), 'x.txt');
    await remove(old.id);
    pass(10);
    await remove((await create({ title: 'recent' })).id);
    pass(19.9);
    expect(await purgeExpiredTrash(app.ctx)).toBe(0);
    pass(0.2);
    expect(await purgeExpiredTrash(app.ctx)).toBe(1);
    expect(app.storage.all('trash')).toHaveLength(1);
    expect(app.driver.inFolder('attachments/files')).toHaveLength(0);
  });

  it('never loses an issue when the move is interrupted', async () => {
    const task = await create();
    await app.storage.settled();
    app.driver.failWhen((op, target) => op === 'put' && target.startsWith('trash/'));
    await owner.delete(`/issues/${task.id}`).expect(200);
    await app.storage.settled();
    app.driver.heal();
    const reopened = await createTestApp({ driver: app.driver });
    expect(reopened.storage.all('issues')).toHaveLength(0);
    expect(reopened.storage.all('trash')[0]!.issues[0]!.id).toBe(task.id);
  });
});
