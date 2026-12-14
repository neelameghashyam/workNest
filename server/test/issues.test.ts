import { textDoc, type IssueDetail, type IssueSummary, type ProjectView } from '@worknest/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { cleanFileName } from '../src/modules/attachments/attachments.routes';
import { createTestApp, type Client, type TestApp } from './helpers';

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('rest of the image'),
]);
const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

describe('projects and issues', () => {
  let app: TestApp;
  let owner: Client;
  let ana: Client;
  let project: ProjectView;
  beforeEach(async () => {
    app = await createTestApp();
    owner = await app.owner();
    ana = await app.member(owner, 'Ana');
    project = (await owner.post('/projects', { key: 'work', name: 'Worknest', components: ['API', 'Web'] }))
      .body;
  });
  const create = async (body: object = {}, by = owner): Promise<IssueDetail> => {
    const res = await by.post('/issues', { projectId: project.id, type: 'TASK', title: 'Do it', ...body });
    if (res.status !== 201) throw new Error(res.text);
    return res.body as IssueDetail;
  };
  const inbox = async (client: Client) =>
    (await client.get('/notifications')).body as { unread: number; items: { id: string; type: string }[] };

  it('creates, edits and archives projects with unique keys', async () => {
    expect(project).toMatchObject({ key: 'WORK', status: 'ACTIVE', leadId: owner.id });
    expect(code(await ana.post('/projects', { key: 'WORK', name: 'Again' }))).toBe('KEY_TAKEN');
    const renamed = await ana.put('/projects/WORK', { name: 'Renamed', version: 1 });
    expect(renamed.body).toMatchObject({ name: 'Renamed', version: 2 });
    expect(code(await ana.put('/projects/WORK', { name: 'Stale', version: 1 }))).toBe('VERSION_CONFLICT');
    expect(code(await ana.delete('/projects/WORK'))).toBe('FORBIDDEN');
    expect((await owner.delete('/projects/WORK')).body.status).toBe('ARCHIVED');
    const blocked = await owner.post('/issues', { projectId: project.id, type: 'TASK', title: 'x' });
    expect(code(blocked)).toBe('PROJECT_ARCHIVED');
    expect((await owner.put('/projects/WORK', { status: 'ACTIVE', version: 3 })).body.archivedAt).toBeNull();
  });

  it('gives every issue a unique sequential key, even when created at the same time', async () => {
    const issues = await Promise.all(Array.from({ length: 12 }, (_, i) => create({}, i % 2 ? owner : ana)));
    const keys = issues.map((i) => i.key).sort();
    expect(keys[0]).toBe('WORK-001');
    expect(keys.at(-1)).toBe('WORK-012');
    expect(new Set(keys).size).toBe(12);
    await owner.delete('/issues/WORK-012').expect(200);
    expect((await create()).key).toBe('WORK-013');
  });

  it('keeps rich text through a restart', async () => {
    const description = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Goal' }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    { type: 'text', text: 'one', marks: [{ type: 'bold' }, { type: 'underline' }] },
                    { type: 'hardBreak' },
                    { type: 'text', text: 'два 🎯' },
                  ],
                },
              ],
            },
          ],
        },
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  attrs: { colspan: 1, rowspan: 1, colwidth: null },
                  content: [{ type: 'paragraph' }],
                },
              ],
            },
          ],
        },
      ],
    };
    const issue = await create({ description });
    await app.restart();
    expect(((await owner.get(`/issues/${issue.key}`)).body as IssueDetail).description).toEqual(description);
  });

  it('takes the actor from the session, never from the request', async () => {
    const issue = await create({ reporterId: owner.id, actorId: owner.id }, ana);
    expect(issue.reporterId).toBe(ana.id);
    const events = (await owner.get(`/issues/${issue.id}/activity`)).body as { actorId: string }[];
    expect(events[0]!.actorId).toBe(ana.id);
  });

  it('records field changes with readable values', async () => {
    const issue = await create();
    const patch = {
      version: 1,
      priority: 'HIGH',
      assigneeId: ana.id,
      estimateMinutes: 90,
      labels: ['ui', 'ui'],
      dueDate: '2026-06-20',
    };
    const res = await owner.put(`/issues/${issue.key}`, patch);
    expect(res.body).toMatchObject({ version: 2, labels: ['ui'], priority: 'HIGH' });
    const { config } = (await owner.get('/settings')).body as { config: { labels: string[] } };
    expect(config.labels).toEqual(['ui']);
    const [event] = (await owner.get(`/issues/${issue.key}/activity`)).body as { changes: object[] }[];
    expect(event!.changes).toEqual(
      expect.arrayContaining([
        { field: 'priority', from: 'No priority', to: 'High' },
        { field: 'assigneeId', from: null, to: 'Ana' },
        { field: 'estimateMinutes', from: null, to: '1h 30m' },
      ]),
    );
  });

  it('lets only one of two conflicting edits win', async () => {
    const issue = await create();
    const results = await Promise.all([
      owner.put(`/issues/${issue.id}`, { title: 'Mine', version: 1 }),
      ana.put(`/issues/${issue.id}`, { title: 'Hers', version: 1 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.map(code)).toContain('VERSION_CONFLICT');
  });

  it('enforces the hierarchy', async () => {
    const epic = await create({ type: 'EPIC' });
    const story = await create({ type: 'STORY', parentId: epic.id });
    const sub = await create({ type: 'SUBTASK', parentId: story.id });
    expect((await owner.get(`/issues/${story.id}`)).body).toMatchObject({
      parent: { key: epic.key },
      children: [{ key: sub.key }],
    });
    const attempt = (body: object) => owner.post('/issues', { projectId: project.id, title: 'x', ...body });
    expect(code(await attempt({ type: 'SUBTASK' }))).toBe('PARENT_REQUIRED');
    expect(code(await attempt({ type: 'SUBTASK', parentId: epic.id }))).toBe('INVALID_PARENT');
    expect(code(await attempt({ type: 'TASK', parentId: story.id }))).toBe('INVALID_PARENT');
    expect(code(await owner.put(`/issues/${story.id}`, { type: 'EPIC', version: 1 }))).toBe('HAS_CHILDREN');
    expect(code(await attempt({ type: 'TASK', components: ['Nope'] }))).toBe('UNKNOWN_COMPONENT');
  });

  it('counts the progress of epics and filters by them', async () => {
    const [epic, other] = [await create({ type: 'EPIC', title: 'Billing' }), await create({ type: 'EPIC' })];
    const story = await create({ parentId: epic.id, storyPoints: 5, status: 'DONE' });
    const task = await create({ parentId: epic.id, storyPoints: 3 });
    const sub = await create({ type: 'SUBTASK', parentId: task.id, storyPoints: 1, status: 'DONE' });
    const loose = await create();
    const keys = async (epicId: string) =>
      ((await owner.get(`/issues?sort=key&epicId=${epicId}`)).body as IssueSummary[]).map((i) => i.key);

    const list = (await owner.get('/issues?sort=key')).body as IssueSummary[];
    const find = (id: string) => list.find((i) => i.id === id)!;
    // Subtasks are part of their parent and not counted again.
    expect(find(epic.id).progress).toEqual({ total: 2, done: 1, points: 8, donePoints: 5 });
    expect(find(other.id).progress.total).toBe(0);
    expect(find(task.id).progress).toMatchObject({ total: 1, done: 1 });
    expect(find(sub.id).epic).toEqual({ id: epic.id, key: epic.key, title: 'Billing' });
    expect([find(epic.id).epic, find(loose.id).epic]).toEqual([null, null]);
    expect((await owner.get(`/issues/${epic.id}`)).body.progress.points).toBe(8);

    expect(await keys(epic.id)).toEqual([epic, story, task, sub].map((i) => i.key));
    expect(await keys('none')).toEqual([loose.key]);
    expect(await keys(`none,${other.id}`)).toEqual([other.key, loose.key]);

    // Subtasks follow their parent to another epic.
    await owner.put(`/issues/${task.id}`, { parentId: other.id, version: 1 }).expect(200);
    expect(await keys(other.id)).toEqual([other, task, sub].map((i) => i.key));
    expect(await keys(epic.id)).toEqual([epic, story].map((i) => i.key));
  });

  it('persists board moves and their order', async () => {
    const [a, b, c] = [await create(), await create(), await create()];
    for (const i of [a, b])
      await owner.patch(`/issues/${i.id}/status`, { status: 'IN_PROGRESS' }).expect(200);
    await ana
      .patch(`/issues/${c.id}/status`, { status: 'IN_PROGRESS', beforeId: a.id, afterId: b.id })
      .expect(200);
    const column = async () =>
      ((await owner.get('/issues?status=IN_PROGRESS')).body as IssueDetail[]).map((i) => i.key);
    expect(await column()).toEqual([a.key, c.key, b.key]);
    await owner.patch(`/issues/${b.id}/status`, { status: 'IN_PROGRESS', afterId: a.id }).expect(200);
    await app.restart();
    expect(await column()).toEqual([b.key, a.key, c.key]);
  });

  it('keeps ordering correct when ranks run out of room', async () => {
    const issues = [await create(), await create(), await create()];
    const [top, x, y] = issues as [IssueDetail, IssueDetail, IssueDetail];
    let [first, second] = [x, y];
    for (let i = 0; i < 45; i++) {
      await owner.patch(`/issues/${second.id}/status`, {
        status: 'BACKLOG',
        beforeId: top.id,
        afterId: first.id,
      });
      [first, second] = [second, first];
      const order = ((await owner.get('/issues')).body as IssueDetail[]).map((issue) => issue.id);
      expect(order).toEqual([top.id, first.id, second.id]);
    }
  });

  it('sets the completion date and follows the configured workflow', async () => {
    const issue = await create();
    const done = await owner.patch(`/issues/${issue.id}/status`, { status: 'DONE' });
    expect(done.body.completedAt).toBe(app.time.now.toISOString());
    const reopened = await owner.patch(`/issues/${issue.id}/status`, { status: 'TO_DO' });
    expect(reopened.body.completedAt).toBeNull();
    const transitions = {
      BACKLOG: ['TO_DO'],
      TO_DO: ['IN_PROGRESS'],
      IN_PROGRESS: ['DONE'],
      IN_REVIEW: ['DONE'],
      TESTING: ['DONE'],
      DONE: ['TO_DO'],
    };
    await owner.patch('/settings/config', { transitions }).expect(200);
    expect(code(await ana.patch(`/issues/${issue.id}/status`, { status: 'DONE' }))).toBe(
      'TRANSITION_NOT_ALLOWED',
    );
    await ana.patch(`/issues/${issue.id}/status`, { status: 'IN_PROGRESS' }).expect(200);
  });

  it('filters, searches and sorts', async () => {
    await create({ title: 'Login page', priority: 'LOW', labels: ['auth'], assigneeId: ana.id });
    await create({ title: 'Crash', type: 'BUG', priority: 'URGENT', dueDate: '2026-06-01' });
    await create({ title: 'Docs', description: textDoc('Explain the OAuth login') });
    const keys = async (query: string) =>
      ((await owner.get(`/issues?${query}`)).body as IssueDetail[]).map((i) => i.title);
    expect(await keys('q=login')).toEqual(['Login page', 'Docs']);
    expect(await keys('type=BUG,STORY')).toEqual(['Crash']);
    expect(await keys('assigneeId=none&sort=priority')).toEqual(['Crash', 'Docs']);
    expect(await keys(`assigneeId=${ana.id},none&sort=title&order=desc`)).toEqual([
      'Login page',
      'Docs',
      'Crash',
    ]);
    expect(await keys('overdue=true')).toEqual(['Crash']);
    expect(await keys('label=auth')).toEqual(['Login page']);
    expect((await owner.get('/issues?sort=hack')).status).toBe(400);
  });

  it('links issues and shows what is blocked', async () => {
    const [a, b] = [await create(), await create()];
    await owner.post(`/issues/${a.id}/links`, { type: 'BLOCKS', issueId: b.id }).expect(201);
    expect(code(await owner.post(`/issues/${b.id}/links`, { type: 'BLOCKS', issueId: a.id }))).toBe(
      'ALREADY_LINKED',
    );
    const view = (await owner.get(`/issues/${b.id}`)).body as IssueDetail;
    expect(view.relations).toMatchObject([{ type: 'BLOCKS', direction: 'INWARD', issue: { key: a.key } }]);
    const list = (await owner.get('/issues')).body as { id: string; blocked: boolean }[];
    expect(list.find((i) => i.id === b.id)!.blocked).toBe(true);
    const removed = await owner.delete(`/issues/${b.id}/links/${view.relations[0]!.linkId}`);
    expect(removed.body.relations).toEqual([]);
  });

  it('comments, notifies the right people and protects authorship', async () => {
    const issue = await create({ assigneeId: ana.id });
    expect((await inbox(ana)).items.map((n) => n.type)).toEqual(['ISSUE_ASSIGNED']);
    const body = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'mention', attrs: { id: ana.id, label: 'Ana' } }] }],
    };
    const comment = (await owner.post(`/issues/${issue.id}/comments`, { body })).body as { id: string };
    await owner.post(`/issues/${issue.id}/comments`, { body: textDoc('plain') }).expect(201);
    expect((await inbox(ana)).items.map((n) => n.type)).toEqual(['COMMENT', 'MENTION', 'ISSUE_ASSIGNED']);
    expect((await inbox(owner)).items.filter((n) => n.type === 'COMMENT')).toHaveLength(0);

    const edit = { body: textDoc('changed'), version: 1 };
    expect(code(await ana.put(`/comments/${comment.id}`, edit))).toBe('FORBIDDEN');
    expect(code(await ana.delete(`/comments/${comment.id}`))).toBe('FORBIDDEN');
    expect((await owner.put(`/comments/${comment.id}`, edit)).body.version).toBe(2);
    expect(code(await owner.post(`/issues/${issue.id}/comments`, { body: textDoc(' ') }))).toBe(
      'EMPTY_COMMENT',
    );

    const first = (await inbox(ana)).items[0]!.id;
    expect((await ana.patch(`/notifications/${first}/read`)).body.unread).toBe(2);
    expect((await owner.patch(`/notifications/${first}/read`)).status).toBe(404);
    expect((await ana.post('/notifications/read-all')).body.unread).toBe(0);
  });

  it('logs work and lets people change only their own entries', async () => {
    const issue = await create({ estimateMinutes: 120 });
    const entry = { minutes: 45, date: '2026-06-16', note: 'Review' };
    const log = (await ana.post(`/issues/${issue.id}/worklogs`, entry)).body as { id: string };
    expect((await owner.get(`/issues/${issue.id}`)).body.loggedMinutes).toBe(45);
    const future = await ana.post(`/issues/${issue.id}/worklogs`, { ...entry, date: '2026-06-18' });
    expect(code(future)).toBe('FUTURE_DATE');
    const ben = await app.member(owner, 'Ben');
    expect(code(await ben.delete(`/worklogs/${log.id}`))).toBe('FORBIDDEN');
    expect((await ana.put(`/worklogs/${log.id}`, { ...entry, minutes: 60 })).body.minutes).toBe(60);
    expect((await owner.get(`/worklogs?memberId=${ana.id}&from=2026-06-10`)).body).toMatchObject([
      { issueKey: 'WORK-001', minutes: 60 },
    ]);
    await owner.delete(`/worklogs/${log.id}`).expect(204);
  });

  it('stores attachments as separate files and serves them safely', async () => {
    const upload = (name: string, content: Buffer, fields: Record<string, string> = {}, by = ana) =>
      by.post('/attachments').field(fields).attach('file', content, name);
    const image = await upload('shot.png', PNG);
    expect(image.status).toBe(201);
    const issue = await create(
      {
        attachmentIds: [image.body.id],
        description: {
          type: 'doc',
          content: [
            { type: 'image', attrs: { attachmentId: image.body.id, src: 'data:image/png;base64,AAA' } },
          ],
        },
      },
      ana,
    );
    expect(issue.attachments[0]).toMatchObject({ fileName: 'shot.png', mimeType: 'image/png' });
    await app.storage.settled();
    expect(JSON.stringify(app.driver.json('issues', `${issue.id}.json`))).not.toContain('base64');
    const served = await owner.get(`/attachments/${image.body.id}/content`);
    expect(served.headers['content-disposition']).toMatch(/^inline/);
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(served.body as Buffer, PNG)).toBe(0);

    const page = await upload('notes.txt', Buffer.from('<script>1</script>'), { issueId: issue.id });
    const text = await owner.get(`/attachments/${page.body.id}/content`);
    expect(text.headers['content-disposition']).toMatch(/^attachment/);

    expect(code(await upload('page.html', Buffer.from('<b>')))).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(code(await upload('fake.png', Buffer.from('<svg/>')))).toBe('FILE_CONTENT_MISMATCH');
    expect(code(await upload('big.txt', Buffer.alloc(10 * 1024 * 1024 + 1)))).toBe('FILE_TOO_LARGE');
    expect((await app.anonymous().get(`/attachments/${image.body.id}/content`)).status).toBe(401);

    expect(app.driver.inFolder('attachments/files')).toHaveLength(2);
    const deleted = await ana.delete(`/issues/${issue.id}`).expect(200);
    // The trash keeps the files until the issue is removed for good.
    expect(app.driver.inFolder('attachments/files')).toHaveLength(2);
    expect(code(await ana.delete(`/trash/${deleted.body.id}`))).toBe('FORBIDDEN');
    await owner.delete(`/trash/${deleted.body.id}`).expect(204);
    expect(app.driver.inFolder('attachments/files')).toHaveLength(0);
  });

  it('deletes an issue with everything attached to it', async () => {
    const story = await create({ type: 'STORY' });
    const sub = await create({ type: 'SUBTASK', parentId: story.id });
    const other = await create();
    await owner.post(`/issues/${other.id}/links`, { type: 'RELATES_TO', issueId: story.id });
    await owner.post(`/issues/${sub.id}/comments`, { body: textDoc('hi') });
    await owner.post(`/issues/${sub.id}/worklogs`, { minutes: 5, date: '2026-06-17' });
    expect(code(await ana.delete(`/issues/${story.id}`))).toBe('FORBIDDEN');
    await owner.delete(`/issues/${story.id}`).expect(200);
    await app.restart();
    expect((await owner.get('/issues')).body).toHaveLength(1);
    expect((await owner.get(`/issues/${other.id}`)).body.relations).toEqual([]);
    expect(app.storage.all('comments')).toHaveLength(0);
    expect(app.storage.all('worklogs')).toHaveLength(0);
  });

  it('pages through activity without gaps', async () => {
    for (let i = 0; i < 5; i++) {
      app.time.now = new Date(app.time.now.getTime() + 86_400_000 / 2);
      await create();
    }
    type Event = { id: string; at: string };
    const all = (await owner.get('/activity?limit=200')).body as Event[];
    const paged: Event[] = [];
    for (;;) {
      const before = paged.length ? `&before=${paged.at(-1)!.at}` : '';
      const page = (await owner.get(`/activity?limit=2${before}`)).body as Event[];
      if (!page.length) break;
      paged.push(...page);
    }
    expect(paged.map((e) => e.id)).toEqual(all.map((e) => e.id));
  });
});

describe('file names', () => {
  it('removes paths and unsafe characters', () => {
    expect(cleanFileName('../../etc/passwd.txt')).toBe('passwd.txt');
    expect(cleanFileName('C:\\x\\a<b>.png')).toBe('ab.png');
    expect(cleanFileName('...')).toBe('file');
    expect(cleanFileName(Buffer.from('résumé.pdf').toString('latin1'))).toBe('résumé.pdf');
    expect(cleanFileName(`${'a'.repeat(300)}.pdf`)).toMatch(/^a{100}\.pdf$/);
  });
});
