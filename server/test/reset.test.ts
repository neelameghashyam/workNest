import { describe, expect, it } from 'vitest';
import { createTestApp, SETUP_CODE, type Client } from './helpers';
import type { MemoryDriver } from '../src/integrations/storage/memory-driver';

const reset = (client: Client, confirm = 'Acme') => client.post('/storage/reset', { confirm });
const names = (driver: MemoryDriver) => [...driver.files.values()].map((f) => `${f.folder}/${f.name}`).sort();
const OWN = ['system/schema-version.json', 'system/storage-manifest.json'];

async function filled(env?: Record<string, string>) {
  const app = await createTestApp(env ? { env } : {});
  const owner = await app.owner();
  const ravi = await app.member(owner, 'Ravi');
  const project = await owner.post('/projects', { key: 'SEC', name: 'Secret plans' });
  expect(project.status).toBe(201);
  const issue = await owner.post('/issues', {
    projectId: (project.body as { id: string }).id,
    type: 'TASK',
    title: 'Hidden treasure',
  });
  expect(issue.status).toBe(201);
  const attached = await owner
    .post('/attachments')
    .field('issueId', (issue.body as { id: string }).id)
    .attach('file', Buffer.from('treasure map'), 'map.txt');
  expect(attached.status).toBe(201);
  expect((await owner.post('/backups')).status).toBe(201);
  await app.storage.settled();
  await app.storage.saveIndexes();
  return { app, owner, ravi };
}

describe('reset', () => {
  it('deletes everything and leads to a fresh workspace', async () => {
    const { app, owner, ravi } = await filled();
    expect(names(app.driver).length).toBeGreaterThan(10);
    const res = await reset(owner);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ complete: true, setupCode: SETUP_CODE });
    expect(names(app.driver)).toEqual(OWN);
    const left = [...app.driver.files.values()].map((f) => f.content.toString()).join();
    expect(left).not.toMatch(/Secret|treasure|Acme|example\.com/);

    expect((await ravi.get('/projects')).status).toBe(401);
    const status = await owner.get('/auth/status');
    expect(status.body).toMatchObject({
      initialized: false,
      authenticated: false,
      pendingIdentity: { email: 'owner@example.com' },
    });
    // The same browser goes straight on, without signing in again.
    owner.csrf = '';
    const input = { token: SETUP_CODE, workspaceName: 'Second', timezone: 'UTC' };
    expect((await owner.post('/auth/bootstrap', input)).status).toBe(201);
    await owner.refresh();
    expect(owner.session.workspace.name).toBe('Second');
    expect((await owner.get('/projects')).body).toEqual([]);
    expect((await owner.get('/backups')).body).toEqual([]);
    await app.restart();
    expect(app.storage.all('members')).toHaveLength(1);
    expect(app.storage.all('issues')).toHaveLength(0);
  });

  it('needs the owner and the name of the workspace', async () => {
    const { app, owner, ravi } = await filled();
    const before = names(app.driver);
    expect((await reset(ravi)).status).toBe(403);
    expect((await reset(app.anonymous())).status).toBe(401);
    expect((await reset(owner, 'acme')).body).toMatchObject({ error: { code: 'NOT_CONFIRMED' } });
    expect((await owner.post('/storage/reset', {})).status).toBe(400);
    expect(names(app.driver)).toEqual(before);
    expect((await owner.get('/projects')).body).toHaveLength(1);
  });

  it('is refused when somebody else would have to set up the next workspace', async () => {
    const { app, owner } = await filled();
    (app.ctx.env as { ownerEmail: string }).ownerEmail = 'other@example.com';
    expect((await reset(owner)).body).toMatchObject({ error: { code: 'NOT_OWNER_EMAIL' } });
    expect(app.storage.all('projects')).toHaveLength(1);
  });

  it('deletes nothing when the storage does not confirm the start', async () => {
    const { app, owner } = await filled();
    const before = names(app.driver);
    app.driver.failWhen((op, target) => op === 'put' && target.endsWith('/reset.json'), {
      afterEffect: true,
    });
    expect((await reset(owner)).status).toBe(503);
    app.driver.heal();
    await app.storage.recover();
    expect(names(app.driver)).toEqual(before);
    await app.restart();
    expect((await owner.get('/projects')).body).toHaveLength(1);
  });

  it('says when files are left, refuses changes and then deletes the rest', async () => {
    const { app, owner } = await filled();
    app.driver.failWhen((op, target) => op === 'remove' && target.startsWith('issues/'));
    expect((await reset(owner)).body).toMatchObject({ complete: false });
    expect(names(app.driver)).toContain('system/reset.json');
    owner.csrf = '';
    const input = { token: SETUP_CODE, workspaceName: 'Second', timezone: 'UTC' };
    expect((await owner.post('/auth/bootstrap', input)).body).toMatchObject({
      error: { code: 'WRITES_PAUSED' },
    });
    app.driver.heal();
    expect((await owner.post('/auth/bootstrap', input)).status).toBe(201);
    expect(app.storage.all('issues')).toHaveLength(0);
    expect(names(app.driver).join()).not.toMatch(/reset\.json|issues\//);
  });

  it('is completed after a crash and not carried out a second time', async () => {
    const { app, owner } = await filled();
    app.driver.failWhen((op, target) => op === 'remove' && !target.startsWith('projects/'));
    expect((await reset(owner)).body).toMatchObject({ complete: false });
    app.driver.heal();
    const marker = app.driver.inFolder('system').find((f) => f.name === 'reset.json')!;
    const next = await createTestApp({ driver: app.driver });
    expect(next.storage.system('workspace')).toBeUndefined();
    expect(names(app.driver)).toEqual(OWN);

    await next.owner();
    await next.storage.settled();
    // A listing that still shows the marker must not delete the new workspace.
    const list = app.driver.list.bind(app.driver);
    app.driver.list = async (folder) =>
      folder === 'system' ? [...(await list(folder)), marker] : list(folder);
    await next.restart();
    expect(next.storage.system('workspace')?.name).toBe('Acme');
  });

  it('refuses what was on its way from the old workspace', async () => {
    const { app, owner } = await filled();
    const { storage } = app;
    const upload = storage.saveFile('attachments/files', 'late.txt', Buffer.from('late'), 'text/plain');
    const resetting = storage.reset();
    const late = storage.transact('late', (tx) => {
      tx.put('members', { ...owner.session.member, googleSub: 'x', joinedAt: tx.now } as never);
    });
    await expect(late).rejects.toMatchObject({ code: 'WORKSPACE_RESET' });
    expect(await resetting).toBe(true);
    await upload;
    await expect(
      storage.saveFile('backups/daily', 'old.json', Buffer.from('{}'), 'application/json'),
    ).rejects.toMatchObject({ code: 'WORKSPACE_RESET' });
    expect(names(app.driver)).toEqual(OWN);
  });
});
