import { textDoc, type BackupListItem, type BackupMeta, type RestorePreview } from '@worknest/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { sha256 } from '../src/lib/crypto';
import { runDailyBackup, type BackupFile } from '../src/modules/backups/backups.service';
import { sendDueReminders } from '../src/modules/notifications/reminders';
import { createTestApp, type Client, type TestApp } from './helpers';

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

describe('backups', () => {
  let app: TestApp;
  let owner: Client;
  let projectId: string;
  beforeEach(async () => {
    app = await createTestApp();
    owner = await app.owner();
    projectId = (await owner.post('/projects', { key: 'WORK', name: 'Worknest' })).body.id as string;
  });
  const create = async (title: string) =>
    (await owner.post('/issues', { projectId, type: 'TASK', title, description: textDoc(title) })).body as {
      id: string;
      key: string;
    };
  const backup = async () => (await owner.post('/backups')).body as BackupMeta;
  const preview = async (id: string) => (await owner.get(`/backups/${id}/preview`)).body as RestorePreview;
  const titles = async () =>
    ((await owner.get('/issues')).body as { title: string }[]).map((i) => i.title).sort();
  const later = () => (app.time.now = new Date(app.time.now.getTime() + 60_000));

  it('restores an earlier state, with a preview, a confirmation and a safety copy', async () => {
    const kept = await create('kept');
    await create('deleted later');
    const meta = await backup();
    expect(meta).toMatchObject({
      kind: 'MANUAL',
      workspaceName: 'Acme',
      schemaVersion: 1,
      counts: { issues: 2 },
    });

    later();
    await owner.put(`/issues/${kept.id}`, { title: 'edited', version: 1 });
    await owner.delete('/issues/WORK-002');
    await create('added later');
    const ana = await app.member(owner, 'Ana');

    const diff = await preview(meta.id);
    expect(diff).toMatchObject({ valid: true, warnings: [] });
    expect(diff.changes.find((c) => c.collection === 'issues')).toEqual({
      collection: 'issues',
      added: 1,
      changed: 1,
      removed: 1,
      unchanged: 0,
    });

    const restore = (body: object) => owner.post(`/backups/${meta.id}/restore`, body);
    expect(code(await restore({ confirm: 'yes', checksum: meta.checksum }))).toBe('NOT_CONFIRMED');
    expect(code(await restore({ confirm: 'Acme', checksum: 'other' }))).toBe('BACKUP_CHANGED');
    expect(await titles()).toEqual(['added later', 'edited']);

    const done = await restore({ confirm: 'Acme', checksum: meta.checksum });
    expect(done.status).toBe(200);
    expect(await titles()).toEqual(['deleted later', 'kept']);
    expect((await ana.get('/auth/me')).status).toBe(200);
    expect(app.storage.all('recoveryLog')[0]!.kind).toBe('RESTORE_COMPLETED');
    const events = app.storage.all('activity').flatMap((s) => s.events.map((e) => e.type));
    expect(events).toEqual(expect.arrayContaining(['ISSUE_DELETED', 'MEMBER_JOINED', 'BACKUP_RESTORED']));

    await app.restart();
    expect(await titles()).toEqual(['deleted later', 'kept']);
    const safety = done.body.safetyBackupId as string;
    const safetyMeta = (await preview(safety)).meta!;
    await owner
      .post(`/backups/${safety}/restore`, { confirm: 'Acme', checksum: safetyMeta.checksum })
      .expect(200);
    expect(await titles()).toEqual(['added later', 'edited']);
  });

  it('never gives access back', async () => {
    const ana = await app.member(owner, 'Ana');
    const meta = await backup();
    await owner.delete(`/team/members/${ana.id}`).expect(200);
    await owner.post(`/backups/${meta.id}/restore`, { confirm: 'Acme', checksum: meta.checksum }).expect(200);
    expect(app.storage.get('members', ana.id)!.status).toBe('DEACTIVATED');
    expect((await ana.get('/auth/me')).status).toBe(401);
  });

  it('carries the trash along and still accepts backups from before it existed', async () => {
    await create('in the trash');
    await create('live');
    const { id: trashId } = (await owner.delete('/issues/WORK-001')).body as { id: string };
    const meta = await backup();
    await owner.delete(`/trash/${trashId}`).expect(204);
    later();
    const restore = (m: { id: string; checksum: string }) =>
      owner.post(`/backups/${m.id}/restore`, { confirm: 'Acme', checksum: m.checksum });
    await restore(meta).expect(200);
    expect(app.storage.all('trash')).toHaveLength(1);
    await owner.post(`/trash/${trashId}/restore`).expect(200);
    expect(await titles()).toEqual(['in the trash', 'live']);

    // A backup without the part for the trash, as earlier versions made them.
    const file = JSON.parse((await owner.get(`/backups/${meta.id}/download`)).text) as BackupFile;
    delete file.data.trash;
    delete file.meta.checksums.trash;
    delete file.meta.counts.trash;
    const { checksum: _old, ...rest } = file.meta;
    rest.id = rest.id.replace(/.{8}$/, '0badc0de');
    file.meta = { ...rest, checksum: sha256(JSON.stringify(rest)) };
    const sent = Buffer.from(JSON.stringify(file));
    await owner.post('/backups/import').attach('file', sent, 'b.json').expect(201);
    await owner.delete('/issues/WORK-002').expect(200);
    await owner.delete('/issues/WORK-001').expect(200);
    const old = await preview(file.meta.id);
    expect(old).toMatchObject({ valid: true });
    expect(old.changes.map((c) => c.collection)).not.toContain('trash');
    await restore(file.meta).expect(200);
    expect(await titles()).toEqual(['live']);
    // WORK-001 is not in that backup, so it stays in the trash. WORK-002 is live again and leaves it.
    expect(app.storage.all('trash').map((t) => t.issues[0]!.title)).toEqual(['in the trash']);
  });

  it('refuses damaged or foreign backups', async () => {
    await create('one');
    const meta = await backup();
    const name = `${meta.id}.json`;
    const original = app.driver.json('backups/manual', name) as BackupFile;

    app.driver.tamper('backups/manual', name, (b: BackupFile) => {
      b.data.issues[0] = { ...b.data.issues[0]!, title: 'tampered' };
      return b;
    });
    const tampered = await preview(meta.id);
    expect(tampered.valid).toBe(false);
    expect(tampered.problems.join()).toMatch(/checksum of "issues"/);
    const attempt = await owner.post(`/backups/${meta.id}/restore`, {
      confirm: 'Acme',
      checksum: meta.checksum,
    });
    expect(code(attempt)).toBe('INVALID_BACKUP');

    app.driver.tamper('backups/manual', name, () => ({ hello: 1 }));
    expect((await preview(meta.id)).problems[0]).toMatch(/not a Worknest backup/);

    const elsewhere = await createTestApp();
    const other = await elsewhere.owner();
    await other.post('/projects', { key: 'X1', name: 'Has data' }).expect(201);
    const upload = await other
      .post('/backups/import')
      .attach('file', Buffer.from(JSON.stringify(original)), 'b.json');
    expect(upload.status).toBe(201);
    expect((await other.get(`/backups/${meta.id}/preview`)).body.problems[0]).toMatch(/another workspace/);
  });

  it('recovers a lost workspace from a downloaded file', async () => {
    const ana = await app.member(owner, 'Ana');
    await create('survivor');
    const meta = await backup();
    const file = (await owner.get(`/backups/${meta.id}/download`)).text;

    const fresh = await createTestApp();
    const again = await fresh.owner();
    const junk = await again.post('/backups/import').attach('file', Buffer.from('{}'), 'b.json');
    expect(code(junk)).toBe('INVALID_BACKUP');
    await again.post('/backups/import').attach('file', Buffer.from(file), 'b.json').expect(201);
    await again.post(`/backups/${meta.id}/restore`, { confirm: 'Acme', checksum: meta.checksum }).expect(200);
    await again.refresh();
    expect(again.id).toBe(owner.id);
    expect(((await again.get('/issues')).body as { title: string }[])[0]!.title).toBe('survivor');
    expect(
      fresh.storage
        .all('members')
        .map((m) => [m.id, m.role, m.status])
        .sort(),
    ).toEqual(
      [
        [owner.id, 'OWNER', 'ACTIVE'],
        [ana.id, 'MEMBER', 'DEACTIVATED'],
      ].sort(),
    );
  });

  it('finishes an interrupted restore after a crash', async () => {
    await create('original');
    const meta = await backup();
    await owner.put('/issues/WORK-001', { title: 'edited', version: 1 });
    await app.storage.settled();
    app.driver.failWhen((op, target) => op === 'put' && target.startsWith('issues/'));
    const res = await owner.post(`/backups/${meta.id}/restore`, { confirm: 'Acme', checksum: meta.checksum });
    // The restore is recorded completely, so it counts even though the files could not be written.
    expect(res.status).toBe(200);
    await app.storage.settled();
    app.driver.heal();
    const reopened = await createTestApp({ driver: app.driver });
    expect(reopened.storage.all('issues').map((i) => i.title)).toEqual(['original']);
    expect(reopened.storage.all('recoveryLog').map((r) => r.kind)).toContain('JOURNAL_REPLAYED');
  });

  it('runs once a day and keeps two weeks', async () => {
    expect(await runDailyBackup(app.ctx)).toBe(true);
    expect(await runDailyBackup(app.ctx)).toBe(false);
    for (let i = 0; i < 16; i++) {
      app.time.now = new Date(app.time.now.getTime() + 86_400_000);
      expect(await runDailyBackup(app.ctx)).toBe(true);
    }
    expect(app.driver.inFolder('backups/daily')).toHaveLength(14);
  });

  it('is limited to the owner', async () => {
    const ana = await app.member(owner, 'Ana');
    const { id } = await backup();
    const attempts = [
      ana.get('/backups'),
      ana.post('/backups'),
      ana.get(`/backups/${id}/download`),
      ana.post(`/backups/${id}/restore`, { confirm: 'Acme', checksum: 'x' }),
      ana.get('/storage/status'),
      ana.post('/storage/rebuild-indexes'),
    ];
    for (const res of await Promise.all(attempts)) expect(code(res)).toBe('FORBIDDEN');
    const list = (await owner.get('/backups')).body as BackupListItem[];
    expect(list).toHaveLength(1);
    expect((await owner.get('/backups/..%2F..%2Fmembers/download')).status).toBe(404);
  });

  it('reports storage status and rebuilds indexes', async () => {
    await create('x');
    const status = await owner.get('/storage/status');
    expect(status.body).toMatchObject({
      driver: 'memory',
      state: 'READY',
      records: { issues: 1, members: 1 },
    });
    const rebuilt = await owner.post('/storage/rebuild-indexes');
    expect(rebuilt.body.recoveryLog[0].kind).toBe('INDEX_REBUILT');
  });

  it('sends each due date reminder once', async () => {
    const ana = await app.member(owner, 'Ana');
    const due = (dueDate: string) =>
      owner
        .post('/issues', { projectId, type: 'TASK', title: 'Due', assigneeId: ana.id, dueDate })
        .expect(201);
    await due('2026-06-18');
    await due('2026-06-16');
    await due('2026-06-25');
    await due('2026-05-01');
    expect(await sendDueReminders(app.ctx)).toBe(2);
    expect(await sendDueReminders(app.ctx)).toBe(0);
    const types = app.storage.get('notifications', ana.id)!.items.map((n) => n.type);
    expect(types.slice(0, 2).sort()).toEqual(['DUE_SOON', 'OVERDUE']);
  });
});
