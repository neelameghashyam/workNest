import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BackupCopyStatus, BackupMeta, RestorePreview } from '@worknest/shared';
import type { Test } from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runDailyBackup, secondCopyStatus, updateSecondCopy } from '../src/modules/backups/backups.service';
import { createTestApp, type Client, type TestApp } from './helpers';

const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;
const binary = (req: Test) =>
  req.buffer(true).parse((res, done) => {
    const chunks: Buffer[] = [];
    (res as unknown as NodeJS.ReadableStream)
      .on('data', (c: Buffer) => chunks.push(c))
      .on('end', () => done(null, Buffer.concat(chunks)));
  });
const FILES = {
  'notes.txt': Buffer.from('first notes'),
  'table.csv': Buffer.from('a;b\n1;2\n'),
  'picture.png': Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(200_000, 7),
  ]),
};

describe('backups with attached files', () => {
  let app: TestApp;
  let owner: Client;
  let folder: string;
  let ids: Record<string, string>;
  beforeEach(async () => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'worknest-copy-'));
    fs.rmSync(folder, { recursive: true });
    app = await createTestApp({ env: { BACKUP_COPY_DIR: folder } });
    owner = await app.owner();
    const projectId = (await owner.post('/projects', { key: 'WORK', name: 'Worknest' })).body.id as string;
    ids = {};
    for (const [name, content] of Object.entries(FILES)) {
      const issue = await owner.post('/issues', { projectId, type: 'TASK', title: name }).expect(201);
      const res = await owner
        .post('/attachments')
        .field('issueId', issue.body.id as string)
        .attach('file', content, name);
      ids[name] = res.body.id as string;
    }
    // One of the files belongs to a deleted issue.
    await owner.delete('/issues/WORK-003').expect(200);
  });
  afterEach(() => fs.rmSync(folder, { recursive: true, force: true }));

  const backup = async () => (await owner.post('/backups')).body as BackupMeta;
  const archive = async (id: string) =>
    (await binary(owner.get(`/backups/${id}/archive`)).expect(200)).body as Buffer;
  const upload = (to: Client, content: Buffer) =>
    to.post('/backups/import').attach('file', content, 'worknest.zip');
  const restore = (to: Client, meta: BackupMeta) =>
    to.post(`/backups/${meta.id}/restore`, { confirm: 'Acme', checksum: meta.checksum });
  const settle = async (of = app) => updateSecondCopy(of.ctx);
  async function expectEverything(of: Client) {
    const trash = (await of.get('/trash')).body as { id: string }[];
    await of.post(`/trash/${trash[0]!.id}/restore`).expect(200);
    for (const [name, content] of Object.entries(FILES)) {
      const res = await binary(of.get(`/attachments/${ids[name]}/content`)).expect(200);
      expect(Buffer.compare(res.body as Buffer, content)).toBe(0);
    }
  }

  it('brings a lost workspace back from one zip file, byte by byte', async () => {
    const meta = await backup();
    const zip = await archive(meta.id);
    const fresh = await createTestApp();
    const again = await fresh.owner();
    const added = await upload(again, zip);
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ id: meta.id, filesAdded: 3 });
    const preview = (await again.get(`/backups/${meta.id}/preview`)).body as RestorePreview;
    expect(preview).toMatchObject({ valid: true, warnings: [] });
    await restore(again, meta).expect(200);
    await again.refresh();
    await expectEverything(again);
  });

  it('puts deleted files back into the same workspace and adds nothing twice', async () => {
    const meta = await backup();
    const zip = await archive(meta.id);
    fs.rmSync(folder, { recursive: true, force: true });
    await settle();
    fs.rmSync(folder, { recursive: true, force: true });
    await owner.delete(`/attachments/${ids['notes.txt']}`).expect(204);
    const preview = async () => (await owner.get(`/backups/${meta.id}/preview`)).body as RestorePreview;
    expect((await preview()).warnings[0]).toMatch(/^1 attached file is no longer there/);
    expect((await upload(owner, zip)).body).toMatchObject({ filesAdded: 1 });
    expect((await upload(owner, zip)).body).toMatchObject({ filesAdded: 0 });
    expect(app.driver.inFolder('attachments/files')).toHaveLength(3);
    expect((await preview()).warnings).toEqual([]);
    await restore(owner, meta).expect(200);
    await expectEverything(owner);
  });

  it('refuses damaged archives before anything is added', async () => {
    const meta = await backup();
    const zip = await archive(meta.id);
    const fresh = await createTestApp();
    const again = await fresh.owner();
    const broken = Buffer.from(zip);
    // Inside the picture, which is stored without compression.
    broken[broken.indexOf(Buffer.alloc(1000, 7)) + 500] = 8;
    expect(code(await upload(again, broken))).toBe('INVALID_BACKUP');
    expect(code(await upload(again, zip.subarray(0, zip.length / 2)))).toBe('INVALID_BACKUP');
    expect(code(await upload(again, Buffer.from('PK nothing else')))).toBe('INVALID_BACKUP');
    expect(fresh.driver.inFolder('attachments/files')).toHaveLength(0);
    expect(fresh.driver.inFolder('backups/manual')).toHaveLength(0);

    await again.post('/projects', { key: 'X1', name: 'Has data' }).expect(201);
    expect((await upload(again, zip)).body.error.message).toMatch(/another workspace/);
    expect(fresh.driver.inFolder('attachments/files')).toHaveLength(0);
  });

  it('cuts the download when a file cannot be read', async () => {
    const meta = await backup();
    await settle();
    fs.rmSync(folder, { recursive: true, force: true });
    app.driver.failWhen((op, target) => op === 'read' && target.endsWith('.csv'));
    await expect(binary(owner.get(`/backups/${meta.id}/archive`))).rejects.toThrow();
    app.driver.heal();
  });

  it('keeps a second copy from which everything can be restored', async () => {
    // Asked directly, because the session ends before the two weeks of this test are over.
    const status = () => secondCopyStatus(app.ctx);
    const meta = await backup();
    await settle();
    expect(await status()).toMatchObject({
      folder,
      backups: 1,
      newest: meta.createdAt.replace(/\.\d+Z/, '.000Z'),
    });
    expect(fs.readdirSync(path.join(folder, 'files'))).toHaveLength(3);
    const before = fs.statSync(path.join(folder, 'files', `${ids['notes.txt']}.txt`)).mtimeMs;

    for (let i = 0; i < 16; i++) {
      app.time.now = new Date(app.time.now.getTime() + 86_400_000);
      await runDailyBackup(app.ctx);
      await settle();
    }
    // 14 daily ones and the one made by hand.
    expect((await status()).backups).toBe(15);
    expect(fs.statSync(path.join(folder, 'files', `${ids['notes.txt']}.txt`)).mtimeMs).toBe(before);
    expect(fs.readdirSync(folder).filter((name) => name.endsWith('.part'))).toEqual([]);

    // Another installation that has the folder, but none of the files.
    const fresh = await createTestApp({ env: { BACKUP_COPY_DIR: folder } });
    const again = await fresh.owner();
    const json = fs.readFileSync(path.join(folder, `${meta.id}.json`));
    await again.post('/backups/import').attach('file', json, 'b.json').expect(201);
    expect((await again.get(`/backups/${meta.id}/preview`)).body.warnings).toEqual([]);
    await restore(again, meta).expect(200);
    await again.refresh();
    await expectEverything(again);
  });

  it('reports a folder that cannot be written without failing the backup', async () => {
    fs.writeFileSync(folder, 'a file where the folder should be');
    await backup();
    await settle();
    const status = (await owner.get('/backups/copy')).body as BackupCopyStatus;
    expect(status.error).toBeTruthy();
    expect((await owner.get('/backups')).body).toHaveLength(1);
    fs.rmSync(folder);
    expect((await owner.post('/backups/copy')).body).toMatchObject({ error: null, backups: 1 });

    const ana = await app.member(owner, 'Ana');
    expect(code(await ana.get('/backups/copy'))).toBe('FORBIDDEN');
    const plain = await createTestApp();
    expect((await (await plain.owner()).get('/backups/copy')).body).toMatchObject({ folder: null });
  });
});
