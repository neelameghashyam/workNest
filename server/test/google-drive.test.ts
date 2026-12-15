import { randomBytes } from 'node:crypto';
import net from 'node:net';
import type { Worklog } from '@worknest/shared';
import { pino } from 'pino';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { toDriverError } from '../src/integrations/google-drive/errors';
import { GoogleDriveDriver } from '../src/integrations/google-drive/google-drive-driver';
import { DriveStorageService } from '../src/integrations/storage/drive-storage-service';
import { ALL_FOLDERS } from '../src/integrations/storage/layout';
import { DriverError } from '../src/integrations/storage/types';
import { FakeDrive } from './fake-drive';

const SECRET = 'refresh-token-secret';
let fake: FakeDrive;
const connect = () =>
  new GoogleDriveDriver({
    clientId: 'client',
    clientSecret: 'client-secret',
    refreshToken: SECRET,
    rootName: "Asha's workspace",
    rootUrl: fake.url,
    tokenUrl: `${fake.url}/token`,
  });
const ready = async () => {
  const driver = connect();
  await driver.init(ALL_FOLDERS);
  return driver;
};
const kind = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof DriverError ? e.kind : String(e)),
  );
const isUpload = (_method: string, path: string) => path.startsWith('/upload');

/** Nothing in here may ever reach Google. */
const realConnect = net.Socket.prototype.connect;
beforeAll(() => {
  net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
    if (!JSON.stringify(args[0]).includes('127.0.0.1'))
      throw new Error('A test tried to leave this computer');
    return realConnect.apply(this, args as never);
  } as typeof realConnect;
});
afterAll(() => {
  net.Socket.prototype.connect = realConnect;
});

beforeEach(async () => {
  fake = await new FakeDrive().start();
});
afterEach(() => fake.stop());

describe('GoogleDriveDriver folders', () => {
  it('creates the folder tree once and finds it again after a rename in Drive', async () => {
    await ready();
    const count = fake.files.size;
    expect(count).toBe(new Set(ALL_FOLDERS).size + 1);
    expect(fake.folder('attachments/files')!.parents).toEqual([fake.folder('attachments')!.id]);
    fake.folder('issues')!.name = 'Renamed by hand';
    await ready();
    expect(fake.files.size).toBe(count);
  });

  it('does not create a folder twice when the answer got lost', async () => {
    const driver = connect();
    fake.fail((m, p) => m === 'POST' && p === '/drive/v3/files', { afterEffect: true });
    expect(await kind(driver.init(ALL_FOLDERS))).toBe('transient');
    await driver.init(ALL_FOLDERS);
    expect(fake.files.size).toBe(new Set(ALL_FOLDERS).size + 1);
  });

  it('refuses to start over while its folder is in the trash', async () => {
    await ready();
    fake.folder('issues')!.trashed = true;
    await expect(connect().init(ALL_FOLDERS)).rejects.toThrow(/trash.*issues/);
    for (const file of fake.files.values()) file.trashed = true;
    await expect(connect().init(ALL_FOLDERS)).rejects.toThrow(/trash/);
  });
});

describe('GoogleDriveDriver files', () => {
  it('stores, lists over several pages, reads, replaces and deletes', async () => {
    const driver = await ready();
    const contents = ['null', '{"a":"ü → 漢字"}', '[]', '1', '2'];
    for (const [i, content] of contents.entries())
      await driver.put({
        id: await driver.allocate(),
        folder: 'issues',
        name: `${i}.json`,
        mimeType: 'application/json',
        content: Buffer.from(content),
      });
    const listed = await driver.list('issues');
    expect(listed.map((f) => f.name)).toEqual(['0.json', '1.json', '2.json', '3.json', '4.json']);
    const second = listed[1]!;
    expect((await driver.read(second.id)).toString()).toBe(contents[1]);
    expect(await driver.stat(second.id)).toEqual(second);

    const changed = await driver.put({
      ...second,
      folder: 'issues',
      mimeType: 'application/json',
      content: Buffer.from('{}'),
    });
    expect(changed.revision).not.toBe(second.revision);
    expect(await driver.list('issues')).toHaveLength(5);

    await driver.remove(second.id);
    await driver.remove(second.id);
    expect(await driver.stat(second.id)).toBeNull();
    expect(await kind(driver.read(second.id))).toBe('not-found');
  });

  it('keeps binary content intact, also above the size of a simple upload', async () => {
    const driver = await ready();
    for (const size of [4096, 6 * 1024 * 1024]) {
      const content = randomBytes(size);
      const file = {
        id: await driver.allocate(),
        folder: 'attachments/files',
        name: 'photo.png',
        mimeType: 'image/png',
        content,
      };
      await driver.put(file);
      expect((await driver.read(file.id)).equals(content)).toBe(true);
      await driver.put({ ...file, content: content.subarray(1) });
      expect((await driver.read(file.id)).length).toBe(size - 1);
    }
    expect(fake.uploads.size).toBe(2);
    expect(fake.inFolder('attachments/files')).toHaveLength(2);
  });

  it('never duplicates a file when a write is repeated', async () => {
    const driver = await ready();
    const file = {
      id: await driver.allocate(),
      folder: 'issues',
      name: 'a.json',
      mimeType: 'application/json',
      content: Buffer.from('{}'),
    };
    fake.fail(isUpload, { afterEffect: true });
    expect(await kind(driver.put(file))).toBe('transient');
    await driver.put(file);
    expect(fake.inFolder('issues')).toHaveLength(1);
  });

  it('writes a file again that was deleted or trashed in Drive', async () => {
    const driver = await ready();
    const file = {
      id: await driver.allocate(),
      folder: 'issues',
      name: 'a.json',
      mimeType: 'application/json',
      content: Buffer.from('{}'),
    };
    await driver.put(file);
    fake.files.get(file.id)!.trashed = true;
    expect(await driver.stat(file.id)).toBeNull();
    await driver.put(file);
    expect(await driver.stat(file.id)).not.toBeNull();
    fake.files.delete(file.id);
    await driver.put(file);
    expect(fake.inFolder('issues')).toHaveLength(1);
  });
});

describe('GoogleDriveDriver failures', () => {
  it('tells apart what can be retried', async () => {
    const driver = await ready();
    const after = async (status: number, reason: string) => {
      fake.fail(() => true, { status, reason });
      return kind(driver.list('issues'));
    };
    expect(await after(403, 'userRateLimitExceeded')).toBe('transient');
    expect(await after(429, 'rateLimitExceeded')).toBe('transient');
    expect(await after(500, 'internalError')).toBe('transient');
    expect(await after(403, 'storageQuotaExceeded')).toBe('full');
    expect(await after(403, 'accessNotConfigured')).toBe('auth');
    expect(await after(403, 'insufficientFilePermissions')).toBe('fatal');
    expect(await after(400, 'badRequest')).toBe('fatal');
  });

  it('passes on how long Google asks to wait', async () => {
    const driver = await ready();
    fake.fail(() => true, { status: 429, reason: 'rateLimitExceeded', headers: { 'retry-after': '7' } });
    await expect(driver.list('issues')).rejects.toMatchObject({ kind: 'transient', retryAfterMs: 7000 });
  });

  it('gets a new access token when the current one is refused', async () => {
    const driver = await ready();
    expect(fake.tokens).toBe(1);
    fake.expireToken();
    if ((await kind(driver.list('issues'))) !== 'ok') await driver.list('issues');
    expect(fake.tokens).toBe(2);
  });

  it('reports withdrawn access without revealing the credentials', async () => {
    fake.refuseToken = true;
    const error = await connect()
      .init(ALL_FOLDERS)
      .catch((e: unknown) => e as DriverError);
    expect(error).toMatchObject({ kind: 'auth' });
    const lines: string[] = [];
    pino({}, { write: (line: string) => void lines.push(line) }).error({ err: error }, 'failed');
    expect(lines.join()).toContain('invalid_grant');
    expect(lines.join()).not.toMatch(/client-secret|refresh-token-secret/);
  });

  it('treats an unreachable service as temporary', () => {
    expect(toDriverError(Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' })).kind).toBe(
      'transient',
    );
  });

  it('reports the account and its space', async () => {
    expect(await (await ready()).account()).toEqual({
      account: 'owner@example.com',
      quota: { usedBytes: 2048, limitBytes: 16106127360 },
    });
  });
});

describe('storage service on Google Drive', () => {
  const retry = { attempts: 4, baseDelayMs: 1, maxDelayMs: 2 };
  const open = async () => {
    const storage = new DriveStorageService({
      driver: connect(),
      logger: pino({ level: 'silent' }),
      retry,
    });
    await storage.start();
    return storage;
  };
  const log = (id: string): Worklog => ({
    id,
    issueId: 'i1',
    projectId: 'p1',
    memberId: 'm1',
    minutes: 10,
    date: '2026-01-01',
    note: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  });

  it('survives rate limits and lost answers, and reads everything back after a restart', async () => {
    const storage = await open();
    fake.fail(isUpload, { times: 2, status: 403, reason: 'userRateLimitExceeded' });
    fake.fail(isUpload, { afterEffect: true });
    await storage.transact('log', (tx) => {
      for (const id of ['a', 'b', 'c', 'd']) tx.put('worklogs', log(id));
    });
    await storage.settled();
    expect(fake.inFolder('worklogs')).toHaveLength(4);
    await storage.stop();
    expect(fake.inFolder('system/journal')).toHaveLength(0);

    const again = await open();
    expect(
      again
        .all('worklogs')
        .map((w) => w.id)
        .sort(),
    ).toEqual(['a', 'b', 'c', 'd']);
    await again.stop();
  });

  it('deletes every stored file on a reset, despite hiccups, and keeps the folders in use', async () => {
    const storage = await open();
    await storage.transact('log', (tx) => {
      for (const id of ['a', 'b', 'c', 'd', 'e']) tx.put('worklogs', log(id));
    });
    await storage.saveFile('attachments/files', 'a.txt', Buffer.from('hello'), 'text/plain');
    await storage.saveFile('backups/daily', 'b.json', Buffer.from('{}'), 'application/json');
    await storage.settled();
    await storage.saveIndexes();
    const folders = new Set(ALL_FOLDERS).size + 1;
    fake.fail((m) => m === 'DELETE', { status: 403, reason: 'userRateLimitExceeded' });
    fake.fail((m) => m === 'DELETE', { afterEffect: true });
    expect(await storage.reset()).toBe(true);
    const left = [...fake.files.values()].filter((f) => !f.mimeType.includes('folder')).map((f) => f.name);
    expect(left.sort()).toEqual(['schema-version.json', 'storage-manifest.json']);
    expect(fake.files.size).toBe(folders + 2);
    await storage.stop();
    const again = await open();
    expect(again.all('worklogs')).toEqual([]);
    expect(fake.files.size).toBe(folders + 2);
    await again.stop();
  });

  it('confirms nothing while Drive refuses the change', async () => {
    const storage = await open();
    fake.fail(isUpload, { times: 100, status: 403, reason: 'storageQuotaExceeded' });
    await expect(storage.transact('log', (tx) => tx.put('worklogs', log('a')))).rejects.toMatchObject({
      code: 'STORAGE_UNAVAILABLE',
      message: expect.stringContaining('full') as string,
    });
    expect(storage.get('worklogs', 'a')).toBeUndefined();
    expect(fake.inFolder('worklogs')).toHaveLength(0);
  });
});
