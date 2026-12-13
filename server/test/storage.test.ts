import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Worklog } from '@worknest/shared';
import { pino } from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DriveStorageService } from '../src/integrations/storage/drive-storage-service';
import { LocalDiskDriver } from '../src/integrations/storage/local-driver';
import { MemoryDriver } from '../src/integrations/storage/memory-driver';
import { DriverError, type StorageDriver } from '../src/integrations/storage/types';

const logger = pino({ level: 'silent' });
const retry = { attempts: 3, baseDelayMs: 1, maxDelayMs: 2 };
const at = '2026-01-01T00:00:00.000Z';
const worklog = (id: string, minutes = 10): Worklog => ({
  id,
  issueId: 'i1',
  projectId: 'p1',
  memberId: 'm1',
  minutes,
  date: '2026-01-01',
  note: '',
  createdAt: at,
  updatedAt: at,
});

async function open(driver: StorageDriver) {
  const storage = new DriveStorageService({ driver, logger, retry });
  await storage.start();
  return storage;
}
const code = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string; message: string }) => e.code ?? e.message,
  );

describe('DriveStorageService', () => {
  let driver: MemoryDriver;
  let storage: DriveStorageService;
  beforeEach(async () => {
    driver = new MemoryDriver();
    storage = await open(driver);
  });
  afterEach(async () => {
    driver.heal();
    await storage.stop();
  });

  const save = (...logs: Worklog[]) =>
    storage.transact('save', (tx) => logs.forEach((w) => tx.put('worklogs', w)));

  it('creates, updates and deletes records as JSON files', async () => {
    await save(worklog('a'));
    expect(driver.json('worklogs', 'a.json')).toMatchObject({ store: 'worklogs', data: { minutes: 10 } });
    await save(worklog('a', 20));
    expect(storage.get('worklogs', 'a')!.minutes).toBe(20);
    expect(driver.inFolder('worklogs')).toHaveLength(1);
    await storage.transact('delete', (tx) => tx.delete('worklogs', 'a'));
    expect(storage.get('worklogs', 'a')).toBeUndefined();
    expect(driver.inFolder('worklogs')).toHaveLength(0);
  });

  it('saves nothing when the operation throws or the record is invalid', async () => {
    const failing = storage.transact('bad', (tx) => {
      tx.put('worklogs', worklog('a'));
      throw new Error('nope');
    });
    await expect(failing).rejects.toThrow('nope');
    await expect(save({ ...worklog('b'), minutes: -5 })).rejects.toThrow(/invalid worklogs/);
    expect(driver.inFolder('worklogs')).toHaveLength(0);
    expect(storage.all('worklogs')).toHaveLength(0);
  });

  it('serializes concurrent read-modify-write operations', async () => {
    await save(worklog('a', 1));
    await Promise.all(
      Array.from({ length: 25 }, () =>
        storage.transact('inc', (tx) => {
          const current = tx.get('worklogs', 'a')!;
          tx.put('worklogs', { ...current, minutes: current.minutes + 1 });
        }),
      ),
    );
    expect(storage.get('worklogs', 'a')!.minutes).toBe(26);
  });

  it('journals operations that touch several files and cleans up afterwards', async () => {
    await save(worklog('a'), worklog('b'));
    await storage.recover();
    const journalWrites = driver.calls.filter(
      (c) => c.operation === 'put' && c.target.startsWith('system/journal/'),
    );
    expect(journalWrites).toHaveLength(1);
    expect(driver.inFolder('system/journal')).toHaveLength(0);
  });

  it('retries rate limits and then succeeds', async () => {
    driver.failWhen((op) => op === 'put', {
      times: 2,
      error: () => new DriverError('transient', 'userRateLimitExceeded'),
    });
    await save(worklog('a'));
    expect(storage.get('worklogs', 'a')).toBeDefined();
  });

  it('does not retry when the account is full and reports that nothing was saved', async () => {
    driver.failWhen((op, target) => op === 'put' && target.startsWith('worklogs/'), {
      error: () => new DriverError('full', 'storageQuotaExceeded'),
    });
    const before = driver.calls.length;
    await expect(save(worklog('a'))).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE', status: 503 });
    expect(driver.calls.slice(before).filter((c) => c.operation === 'put')).toHaveLength(1);
    expect(storage.get('worklogs', 'a')).toBeUndefined();
    expect(storage.currentState).toBe('DEGRADED');
    driver.heal();
    await save(worklog('b'));
    expect(storage.currentState).toBe('READY');
  });

  it('removes a file whose creation succeeded but was reported as failed', async () => {
    driver.failWhen((op, t) => op === 'put' && t === 'worklogs/a.json', { afterEffect: true });
    expect(await code(save(worklog('a')))).toBe('STORAGE_UNAVAILABLE');
    expect(driver.inFolder('worklogs')).toHaveLength(1);
    driver.heal();
    await save(worklog('b'));
    expect(driver.inFolder('worklogs').map((f) => f.name)).toEqual(['b.json']);
  });

  it('leaves no trace when the journal cannot be written', async () => {
    driver.failWhen((op, t) => op === 'put' && t.startsWith('system/journal'), { afterEffect: true });
    expect(await code(save(worklog('a'), worklog('b')))).toBe('STORAGE_UNAVAILABLE');
    driver.heal();
    await storage.recover();
    expect(driver.inFolder('system/journal')).toHaveLength(0);
    expect((await open(driver)).all('worklogs')).toHaveLength(0);
  });

  it('blocks writes after a partial failure, then rolls it forward', async () => {
    driver.failWhen((op, t) => op === 'put' && t === 'worklogs/b.json');
    expect(await code(save(worklog('a'), worklog('b')))).toBe('WRITE_DEFERRED');
    expect((await storage.status()).pendingOperations).toBe(1);
    expect(await code(save(worklog('c')))).toBe('WRITES_PAUSED');
    driver.heal();
    await save(worklog('c'));
    expect(
      storage
        .all('worklogs')
        .map((w) => w.id)
        .sort(),
    ).toEqual(['a', 'b', 'c']);
    expect(driver.inFolder('system/journal')).toHaveLength(0);
  });

  it('completes an interrupted operation after a crash and records it', async () => {
    await save(worklog('old'));
    driver.failWhen((op, t) => (op === 'put' && t === 'worklogs/b.json') || op === 'remove');
    const interrupted = storage.transact('interrupted', (tx) => {
      tx.put('worklogs', worklog('a'));
      tx.put('worklogs', worklog('b'));
      tx.delete('worklogs', 'old');
    });
    expect(await code(interrupted)).toBe('WRITE_DEFERRED');
    driver.heal();
    const restarted = await open(driver);
    expect(
      restarted
        .all('worklogs')
        .map((w) => w.id)
        .sort(),
    ).toEqual(['a', 'b']);
    expect(restarted.all('recoveryLog')[0]).toMatchObject({ kind: 'JOURNAL_REPLAYED' });
    expect(driver.inFolder('system/journal')).toHaveLength(0);
    await restarted.stop();
  });

  it('never lets an old journal overwrite newer data', async () => {
    await save(worklog('a', 1), worklog('b', 1));
    await storage.recover();
    await save(worklog('a', 99));
    await driver.put({
      id: 'stale',
      folder: 'system/journal',
      name: '000000000001.json',
      mimeType: 'application/json',
      content: Buffer.from(
        JSON.stringify({
          seq: 1,
          label: 'stale',
          at,
          ops: [
            {
              store: 'worklogs',
              id: 'a',
              kind: 'put',
              data: worklog('a', 1),
              fileId: driver.inFolder('worklogs').find((f) => f.name === 'a.json')!.id,
            },
          ],
        }),
      ),
    });
    const restarted = await open(driver);
    expect(restarted.get('worklogs', 'a')!.minutes).toBe(99);
    await restarted.stop();
  });

  it('detects files changed outside the app and loads the new version', async () => {
    await save(worklog('a', 1));
    driver.tamper('worklogs', 'a.json', (e: { data: Worklog }) => ({
      ...e,
      data: { ...e.data, minutes: 77 },
    }));
    expect(await code(save(worklog('a', 2)))).toBe('STORAGE_CONFLICT');
    expect(storage.get('worklogs', 'a')!.minutes).toBe(77);
    await save(worklog('a', 3));
    expect(storage.get('worklogs', 'a')!.minutes).toBe(3);
  });

  it('restarts from the saved index and downloads only what changed', async () => {
    await save(...Array.from({ length: 10 }, (_, i) => worklog(`w${i}`)));
    await storage.stop();
    driver.tamper('worklogs', 'w3.json', (e: { data: Worklog }) => ({
      ...e,
      data: { ...e.data, minutes: 55 },
    }));
    driver.calls.length = 0;
    const restarted = await open(driver);
    expect(
      driver.calls.filter((c) => c.operation === 'read' && c.target.startsWith('worklogs/')),
    ).toHaveLength(1);
    expect(restarted.all('worklogs')).toHaveLength(10);
    expect(restarted.get('worklogs', 'w3')!.minutes).toBe(55);
    await restarted.stop();
  });

  it('rebuilds from the record files when an index is corrupt or missing', async () => {
    await save(worklog('a'), worklog('b'));
    await storage.stop();
    const index = driver.inFolder('indexes').find((f) => f.name === 'worklogs.json')!;
    driver.files.get(index.id)!.content = Buffer.from('{broken');
    const restarted = await open(driver);
    expect(restarted.all('worklogs')).toHaveLength(2);
    for (const file of driver.inFolder('indexes')) driver.files.delete(file.id);
    expect(await restarted.rebuildIndexes()).toMatchObject({ records: 2 });
    expect(driver.inFolder('indexes').length).toBeGreaterThan(0);
    await restarted.stop();
  });

  it('reports unreadable records instead of hiding them', async () => {
    await save(worklog('a'), worklog('b'));
    await storage.stop();
    driver.tamper('worklogs', 'a.json', () => ({ nonsense: true }));
    const restarted = await open(driver);
    expect(restarted.all('worklogs')).toHaveLength(1);
    expect((await restarted.status()).message).toMatch(/a\.json could not be read/);
    await restarted.stop();
  });

  it('refuses data written by a newer schema', async () => {
    driver.tamper('system', 'schema-version.json', () => ({ version: 999 }));
    await expect(open(driver)).rejects.toThrow(/schema 999/);
  });
});

describe('LocalDiskDriver', () => {
  it('persists across restarts and stays inside its folder', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'worknest-'));
    try {
      const first = await open(new LocalDiskDriver(root));
      await first.transact('save', (tx) => {
        tx.put('worklogs', worklog('a'));
        tx.put('worklogs', worklog('b'));
      });
      await first.stop();
      const second = await open(new LocalDiskDriver(root));
      expect(second.all('worklogs')).toHaveLength(2);
      await second.stop();
      await expect(new LocalDiskDriver(root).read('../outside.json')).rejects.toThrow(/outside/);
    } finally {
      await fs.rm(root, { recursive: true, force: true });
    }
  });
});
