import {
  SCHEMA_VERSION,
  type CollectionName,
  type RecordTypes,
  type RecoveryLogEntry,
  type StorageStatus,
  type SystemName,
  type SystemRecords,
} from '@worknest/shared';
import { mapLimit } from '../../lib/async';
import { newId } from '../../lib/crypto';
import type { Logger } from '../../lib/logger';
import {
  ALL_FOLDERS,
  INDEX_FOLDER,
  JOURNAL_FOLDER,
  STORES,
  folderOf,
  schemaFor,
  type Envelope,
  type IndexSnapshot,
  type JournalEntry,
  type JournalOp,
  type StoreName,
} from './layout';
import { DEFAULT_RETRY, withRetry, type RetryOptions } from './retry';
import { Transaction, type ReadStore } from './transaction';
import {
  DriverError,
  StorageConflictError,
  StorageUnavailableError,
  WriteDeferredError,
  WritesPausedError,
  type DriverAccount,
  type FileMeta,
  type StorageDriver,
} from './types';

interface CacheEntry {
  fileId: string;
  revision: string;
  seq: number;
  data: object;
}
interface PlannedOp extends JournalOp {
  expected: string | null;
}

export interface StorageOptions {
  driver: StorageDriver;
  logger: Logger;
  clock?: () => Date;
  retry?: RetryOptions;
  snapshotIntervalMs?: number;
  recoveryIntervalMs?: number;
}

const READ_CONCURRENCY = 12;
const WRITE_CONCURRENCY = 5;
const toJson = (value: unknown) => Buffer.from(JSON.stringify(value));
const fromJson = <T>(content: Buffer) => JSON.parse(content.toString('utf8')) as T;

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/**
 * The only component that writes application data.
 *
 * Operations run one at a time. Each one reads the in-memory cache, stages its changes and commits:
 *   1. compare the revision of every touched file with the cached one
 *   2. write a journal file holding the full result (skipped when one file changes, which is atomic by itself)
 *   3. write the files, update the cache and answer the caller
 *   4. delete the journal file before the next operation starts
 * A failure before step 2 finishes leaves nothing behind. A failure after it is rolled forward.
 */
export class DriveStorageService implements ReadStore {
  private readonly driver: StorageDriver;
  private readonly logger: Logger;
  private readonly clock: () => Date;
  private readonly retry: RetryOptions;
  private readonly cache = new Map<StoreName, Map<string, CacheEntry>>(STORES.map((s) => [s, new Map()]));
  private readonly derived = new Map<string, unknown>();

  private tail: Promise<void> = Promise.resolve();
  private depth = 0;
  private seq = 1;
  private state: StorageStatus['state'] = 'STARTING';
  private message: string | null = null;

  /** A committed operation that still has files to write. Blocks other writes until it completes. */
  private pending: { entry: JournalEntry; journalFileId: string } | null = null;
  /** Files that must be gone before the next write: finished journals and creates that may have half succeeded. */
  private readonly leftovers = new Set<string>();

  private readonly dirty = new Set<StoreName>();
  private readonly indexFiles = new Map<StoreName, string>();
  private readonly singletonFiles = new Map<string, string>();
  private problems: string[] = [];
  private timers: NodeJS.Timeout[] = [];
  private snapshotRunning: Promise<void> | null = null;
  private startedAt: string | null = null;
  private lastWriteAt: string | null = null;
  private lastSnapshotAt: string | null = null;
  private accountCache: { at: number; value: DriverAccount; connected: boolean } | null = null;

  constructor(private readonly options: StorageOptions) {
    this.driver = options.driver;
    this.logger = options.logger.child({ component: 'storage' });
    this.clock = options.clock ?? (() => new Date());
    this.retry = options.retry ?? DEFAULT_RETRY;
  }

  // ── Reading ──────────────────────────────────────────────────────────────

  get<C extends CollectionName>(collection: C, id: string | null | undefined): RecordTypes[C] | undefined {
    return id ? (this.cache.get(collection)!.get(id)?.data as RecordTypes[C] | undefined) : undefined;
  }
  all<C extends CollectionName>(collection: C): RecordTypes[C][] {
    return Array.from(this.cache.get(collection)!.values(), (entry) => entry.data as RecordTypes[C]);
  }
  system<N extends SystemName>(name: N): SystemRecords[N] | undefined {
    return this.cache.get('system')!.get(name)?.data as SystemRecords[N] | undefined;
  }
  /** Memoizes a value computed from the cache until the next committed write. */
  derive<T>(key: string, compute: () => T): T {
    if (!this.derived.has(key)) this.derived.set(key, compute());
    return this.derived.get(key) as T;
  }

  // ── Writing ──────────────────────────────────────────────────────────────

  /**
   * Runs `fn` with exclusive access and saves everything it staged. Resolves only after
   * storage has confirmed every file. Rejects, changing nothing, when `fn` throws.
   */
  transact<T>(label: string, fn: (tx: Transaction) => T | Promise<T>): Promise<T> {
    return this.enqueue(async (resolve) => {
      await this.ensureWritable();
      const tx = new Transaction(this, this.clock().toISOString());
      const value = await fn(tx);
      const journalFileId = await this.commit(label, tx);
      resolve(value);
      if (journalFileId) await this.discard(journalFileId);
    });
  }

  private enqueue<T>(job: (resolve: (value: T) => void) => Promise<void>): Promise<T> {
    this.depth++;
    return new Promise<T>((resolve, reject) => {
      this.tail = this.tail.then(async () => {
        try {
          await job(resolve);
        } catch (error) {
          reject(error as Error);
        } finally {
          this.depth--;
        }
      });
    });
  }

  private async commit(label: string, tx: Transaction): Promise<string | null> {
    const plan = await this.plan(tx);
    if (!plan.length) return null;
    await this.checkRevisions(plan);

    const entry: JournalEntry = {
      seq: this.seq++,
      label,
      at: tx.now,
      ops: plan.map(({ expected: _expected, ...op }) => op),
    };

    if (entry.ops.length === 1) {
      const op = entry.ops[0]!;
      try {
        await this.apply(entry, op);
      } catch (error) {
        // The response may have been lost after the file was created, so make sure it does not linger.
        if (op.kind === 'put' && plan[0]!.expected === null) this.leftovers.add(op.fileId);
        throw this.unavailable(error, label);
      }
      this.succeeded();
      return null;
    }

    const name = `${String(entry.seq).padStart(12, '0')}.json`;
    let journalFileId: string | null = null;
    try {
      journalFileId = await this.call(() => this.driver.allocate(JOURNAL_FOLDER, name));
      await this.write(journalFileId, JOURNAL_FOLDER, name, toJson(entry));
    } catch (error) {
      if (journalFileId) this.leftovers.add(journalFileId);
      throw this.unavailable(error, label);
    }

    try {
      await mapLimit(entry.ops, WRITE_CONCURRENCY, (op) => this.apply(entry, op));
    } catch (error) {
      this.pending = { entry, journalFileId };
      this.degrade(error);
      this.logger.error({ err: error, label, seq: entry.seq }, 'write journaled but not fully applied');
      throw new WriteDeferredError(error);
    }
    this.succeeded();
    return journalFileId;
  }

  private async plan(tx: Transaction): Promise<PlannedOp[]> {
    const plan: PlannedOp[] = [];
    for (const [store, changes] of tx.staged) {
      for (const [id, change] of changes) {
        const current = this.cache.get(store)!.get(id);
        if (!change) {
          if (current)
            plan.push({ store, id, fileId: current.fileId, kind: 'delete', expected: current.revision });
          continue;
        }
        if (current && current.data === change.value) continue;
        const parsed = schemaFor(store, id)?.safeParse(change.value);
        if (!parsed?.success)
          throw new Error(
            `Refusing to save invalid ${store}/${id}: ${parsed?.error.message ?? 'unknown record'}`,
          );
        let fileId = current?.fileId;
        if (!fileId) {
          try {
            fileId = await this.call(() => this.driver.allocate(folderOf(store), `${id}.json`));
          } catch (error) {
            throw this.unavailable(error, 'allocate');
          }
        }
        plan.push({ store, id, fileId, kind: 'put', data: parsed.data, expected: current?.revision ?? null });
      }
    }
    return plan;
  }

  /** Detects files edited outside Worknest. Affected records are reloaded and the operation is abandoned. */
  private async checkRevisions(plan: PlannedOp[]): Promise<void> {
    const existing = plan.filter((op) => op.expected !== null);
    const changed: { op: PlannedOp; fresh: CacheEntry | null }[] = [];
    try {
      const metas = await mapLimit(existing, READ_CONCURRENCY, (op) =>
        this.call(() => this.driver.stat(op.fileId)),
      );
      for (const [i, op] of existing.entries()) {
        const meta = metas[i];
        if (meta?.revision === op.expected) continue;
        changed.push({ op, fresh: meta ? (await this.load(op.store, meta)).entry : null });
      }
    } catch (error) {
      throw this.unavailable(error, 'revision check');
    }
    if (!changed.length) return;
    for (const { op, fresh } of changed) {
      const store = this.cache.get(op.store)!;
      if (fresh) store.set(op.id, fresh);
      else store.delete(op.id);
      this.dirty.add(op.store);
    }
    this.derived.clear();
    const files = changed.map(({ op }) => `${op.store}/${op.id}`);
    this.logger.warn({ files }, 'stored files changed outside Worknest');
    throw new StorageConflictError(files);
  }

  private async apply(entry: JournalEntry, op: JournalOp): Promise<void> {
    const store = this.cache.get(op.store)!;
    if (op.kind === 'delete') {
      await this.call(() => this.driver.remove(op.fileId));
      store.delete(op.id);
    } else {
      const envelope: Envelope = {
        schemaVersion: SCHEMA_VERSION,
        store: op.store,
        id: op.id,
        seq: entry.seq,
        savedAt: entry.at,
        data: op.data,
      };
      const meta = await this.write(op.fileId, folderOf(op.store), `${op.id}.json`, toJson(envelope));
      store.set(op.id, {
        fileId: op.fileId,
        revision: meta.revision,
        seq: entry.seq,
        data: deepFreeze(op.data as object),
      });
    }
    this.dirty.add(op.store);
    this.derived.clear();
  }

  /** Finishes interrupted work. Must complete before anything else may be written. */
  private async ensureWritable(): Promise<void> {
    if (this.state === 'STARTING') throw new WritesPausedError(null);
    try {
      for (const fileId of this.leftovers) {
        await this.call(() => this.driver.remove(fileId));
        this.leftovers.delete(fileId);
      }
      if (!this.pending) return;
      const { entry, journalFileId } = this.pending;
      // Writing a file that already went through is harmless: same content, same id.
      await mapLimit(entry.ops, WRITE_CONCURRENCY, (op) => this.apply(entry, op));
      this.pending = null;
      this.leftovers.add(journalFileId);
      this.logger.info({ seq: entry.seq, label: entry.label }, 'interrupted write completed');
      await this.call(() => this.driver.remove(journalFileId));
      this.leftovers.delete(journalFileId);
      this.succeeded();
    } catch (error) {
      this.degrade(error);
      throw new WritesPausedError(error);
    }
  }

  private async discard(fileId: string): Promise<void> {
    this.leftovers.add(fileId);
    try {
      await this.call(() => this.driver.remove(fileId));
      this.leftovers.delete(fileId);
    } catch (error) {
      this.logger.warn({ err: error }, 'cleanup postponed');
    }
  }

  private call<T>(fn: () => Promise<T>): Promise<T> {
    return withRetry(fn, this.retry, (error, attempt) =>
      this.logger.warn({ attempt, reason: error.message }, 'storage call failed, retrying'),
    );
  }
  private write(id: string, folder: string, name: string, content: Buffer, mimeType = 'application/json') {
    return this.call(() => this.driver.put({ id, folder, name, content, mimeType }));
  }
  private succeeded() {
    this.state = 'READY';
    this.message = null;
    this.lastWriteAt = this.clock().toISOString();
  }
  private degrade(error: unknown) {
    this.state = 'DEGRADED';
    this.message = error instanceof Error ? error.message : 'Storage error';
  }
  private unavailable(error: unknown, label: string) {
    this.degrade(error);
    this.logger.error({ err: error, label }, 'write failed, nothing saved');
    return new StorageUnavailableError(error);
  }

  // ── Starting up and recovering ───────────────────────────────────────────

  async start(): Promise<void> {
    await this.call(() => this.driver.init(ALL_FOLDERS));
    await this.checkSchemaVersion();
    const replayed = await this.replayJournal();
    const loaded = await this.loadAll(true);
    this.state = 'READY';
    this.startedAt = this.clock().toISOString();
    if (replayed.length)
      await this.logRecovery('JOURNAL_REPLAYED', `Completed after restart: ${replayed.join(', ')}`);
    await this.writeManifest();
    this.logger.info({ driver: this.driver.kind, ...loaded }, 'storage ready');

    const every = (ms: number, job: () => Promise<unknown>) => {
      const timer = setInterval(
        () => void job().catch((err: unknown) => this.logger.warn({ err }, 'background task failed')),
        ms,
      );
      timer.unref();
      this.timers.push(timer);
    };
    every(this.options.recoveryIntervalMs ?? 15_000, async () => {
      if (this.pending || this.leftovers.size) await this.recover();
    });
    every(this.options.snapshotIntervalMs ?? 300_000, () => this.saveIndexes());
  }

  /** Waits for queued writes, then saves the indexes so the next start is fast. */
  async stop(): Promise<void> {
    this.timers.forEach((timer) => clearInterval(timer));
    this.timers = [];
    await this.tail;
    await this.saveIndexes().catch((err: unknown) =>
      this.logger.warn({ err }, 'could not save indexes on shutdown'),
    );
  }

  /** Completes interrupted writes now instead of waiting for the next write or the timer. */
  recover(): Promise<void> {
    return this.enqueue<void>(async (resolve) => {
      await this.ensureWritable();
      resolve();
    });
  }

  private async checkSchemaVersion(): Promise<void> {
    const files = await this.call(() => this.driver.list('system'));
    for (const file of files) this.singletonFiles.set(file.name, file.id);
    const file = files.find((f) => f.name === 'schema-version.json');
    if (!file) return this.writeSingleton('schema-version.json', { version: SCHEMA_VERSION });
    const { version } = fromJson<{ version: number }>(await this.call(() => this.driver.read(file.id)));
    if (version > SCHEMA_VERSION)
      throw new Error(`The stored data uses schema ${version}; this build only supports ${SCHEMA_VERSION}.`);
  }

  private async replayJournal(): Promise<string[]> {
    const files = await this.call(() => this.driver.list(JOURNAL_FOLDER));
    files.sort((a, b) => a.name.localeCompare(b.name));
    const replayed: string[] = [];
    for (const file of files) {
      const entry = fromJson<JournalEntry>(await this.call(() => this.driver.read(file.id)));
      for (const op of entry.ops) {
        if (op.kind === 'put' && (await this.call(() => this.driver.stat(op.fileId)))) {
          const stored = fromJson<Envelope>(await this.call(() => this.driver.read(op.fileId)));
          if (stored.seq >= entry.seq) continue;
        }
        await this.apply(entry, op);
      }
      await this.call(() => this.driver.remove(file.id));
      replayed.push(`${entry.label} (#${entry.seq})`);
      this.seq = Math.max(this.seq, entry.seq + 1);
    }
    return replayed;
  }

  private async load(store: StoreName, file: FileMeta): Promise<{ id: string; entry: CacheEntry }> {
    const envelope = fromJson<Envelope>(await this.call(() => this.driver.read(file.id)));
    const parsed = schemaFor(store, envelope.id)?.safeParse(envelope.data);
    if (!parsed?.success) throw new Error(parsed?.error.message ?? 'unrecognized record');
    return {
      id: envelope.id,
      entry: {
        fileId: file.id,
        revision: file.revision,
        seq: envelope.seq,
        data: deepFreeze(parsed.data as object),
      },
    };
  }

  private async readIndex(store: StoreName, file: FileMeta | undefined) {
    const known = new Map<string, IndexSnapshot['entries'][number]>();
    if (!file) return known;
    try {
      const snapshot = fromJson<IndexSnapshot>(await this.call(() => this.driver.read(file.id)));
      if (snapshot.schemaVersion === SCHEMA_VERSION)
        for (const entry of snapshot.entries)
          if (schemaFor(store, entry.id)?.safeParse(entry.data).success) known.set(entry.fileId, entry);
    } catch (error) {
      this.logger.warn({ err: error, store }, 'index unreadable, rebuilding from files');
      known.clear();
    }
    return known;
  }

  /**
   * Fills the cache from the folder listings, which are the source of truth. The saved index only
   * spares downloads: an entry is used when its revision still matches the file.
   */
  private async loadAll(useIndexes: boolean): Promise<{ records: number; downloaded: number }> {
    const indexes = await this.call(() => this.driver.list(INDEX_FOLDER));
    const problems: string[] = [];
    const next = new Map<StoreName, Map<string, CacheEntry>>();
    const stale = new Set<StoreName>();
    let downloaded = 0;
    let records = 0;

    for (const store of STORES) {
      const folder = folderOf(store);
      const listed = await this.call(() => this.driver.list(folder));
      const files = listed.filter(
        (f) => store !== 'system' || schemaFor(store, f.name.replace(/\.json$/, '')),
      );
      const index = indexes.find((f) => f.name === `${store}.json`);
      if (index) this.indexFiles.set(store, index.id);
      const known = await this.readIndex(store, useIndexes ? index : undefined);
      const target = new Map<string, CacheEntry>();
      let hits = 0;

      await mapLimit(files, READ_CONCURRENCY, async (file) => {
        let id: string;
        let entry: CacheEntry;
        const indexed = known.get(file.id);
        if (indexed?.revision === file.revision) {
          hits++;
          id = indexed.id;
          entry = {
            fileId: indexed.fileId,
            revision: indexed.revision,
            seq: indexed.seq,
            data: deepFreeze(indexed.data as object),
          };
        } else {
          try {
            ({ id, entry } = await this.load(store, file));
            downloaded++;
          } catch (error) {
            if (error instanceof DriverError) throw error;
            problems.push(`${folder}/${file.name} could not be read`);
            this.logger.error({ err: error, store, file: file.name }, 'unreadable record skipped');
            return;
          }
        }
        const duplicate = target.get(id);
        if (duplicate) problems.push(`${folder}/${id}.json exists more than once; the newest is used`);
        if (!duplicate || duplicate.seq < entry.seq) target.set(id, entry);
      });

      records += target.size;
      for (const entry of target.values()) this.seq = Math.max(this.seq, entry.seq + 1);
      if (hits !== target.size || known.size !== target.size) stale.add(store);
      next.set(store, target);
    }

    for (const [store, entries] of next) this.cache.set(store, entries);
    stale.forEach((store) => this.dirty.add(store));
    this.problems = problems;
    this.derived.clear();
    return { records, downloaded };
  }

  /** Drops the cache and the saved indexes and reads every file again. */
  rebuildIndexes(): Promise<{ records: number }> {
    return this.enqueue(async (resolve) => {
      await this.ensureWritable();
      try {
        const { records } = await this.loadAll(false);
        STORES.forEach((store) => this.dirty.add(store));
        await this.saveIndexes();
        resolve({ records });
      } catch (error) {
        throw this.unavailable(error, 'rebuild indexes');
      }
    });
  }

  /** Saves changed indexes. They are derived data, so a failure here never loses anything. */
  async saveIndexes(): Promise<void> {
    if (this.snapshotRunning) await this.snapshotRunning.catch(() => undefined);
    if (!this.dirty.size) return;
    this.snapshotRunning = this.writeIndexes();
    try {
      await this.snapshotRunning;
    } finally {
      this.snapshotRunning = null;
    }
  }

  private async writeIndexes(): Promise<void> {
    for (const store of [...this.dirty]) {
      const snapshot: IndexSnapshot = {
        schemaVersion: SCHEMA_VERSION,
        builtAt: this.clock().toISOString(),
        entries: Array.from(this.cache.get(store)!, ([id, entry]) => ({ ...entry, id })),
      };
      this.dirty.delete(store);
      try {
        const name = `${store}.json`;
        let fileId = this.indexFiles.get(store);
        if (!fileId) {
          fileId = await this.call(() => this.driver.allocate(INDEX_FOLDER, name));
          this.indexFiles.set(store, fileId);
        }
        await this.write(fileId, INDEX_FOLDER, name, toJson(snapshot));
      } catch (error) {
        this.dirty.add(store);
        throw error;
      }
    }
    this.lastSnapshotAt = this.clock().toISOString();
  }

  private async writeSingleton(name: string, value: unknown): Promise<void> {
    let fileId = this.singletonFiles.get(name);
    if (!fileId) {
      fileId = await this.call(() => this.driver.allocate('system', name));
      this.singletonFiles.set(name, fileId);
    }
    await this.write(fileId, 'system', name, toJson(value));
  }

  private writeManifest() {
    return this.writeSingleton('storage-manifest.json', {
      schemaVersion: SCHEMA_VERSION,
      driver: this.driver.kind,
      startedAt: this.startedAt,
      folders: ALL_FOLDERS,
      ...this.driver.describe(),
      records: this.counts(),
    });
  }

  async logRecovery(kind: RecoveryLogEntry['kind'], detail: string): Promise<void> {
    await this.transact('recovery log', (tx) => {
      tx.put('recoveryLog', { id: newId('rec'), at: tx.now, kind, detail });
    });
  }

  // ── Plain files: attachments and backups ─────────────────────────────────

  async saveFile(folder: string, name: string, content: Buffer, mimeType: string): Promise<FileMeta> {
    let id: string | null = null;
    try {
      id = await this.call(() => this.driver.allocate(folder, name));
      return await this.write(id, folder, name, content, mimeType);
    } catch (error) {
      if (id) this.leftovers.add(id);
      throw this.unavailable(error, 'save file');
    }
  }
  async readFile(fileId: string): Promise<Buffer> {
    try {
      return await this.call(() => this.driver.read(fileId));
    } catch (error) {
      throw new StorageUnavailableError(error);
    }
  }
  async listFiles(folder: string): Promise<FileMeta[]> {
    try {
      return await this.call(() => this.driver.list(folder));
    } catch (error) {
      throw new StorageUnavailableError(error);
    }
  }
  /** Removes a file that no record refers to any more. Anything that fails is retried later. */
  removeFile(fileId: string): Promise<void> {
    return this.discard(fileId);
  }

  // ── Status ───────────────────────────────────────────────────────────────

  get currentState() {
    return this.state;
  }
  private counts(): Record<string, number> {
    return Object.fromEntries(STORES.map((s) => [s, this.cache.get(s)!.size]));
  }

  async status(): Promise<StorageStatus> {
    const now = this.clock().getTime();
    if (!this.accountCache || now - this.accountCache.at > 60_000) {
      try {
        this.accountCache = { at: now, value: await this.driver.account(), connected: true };
      } catch (error) {
        this.logger.warn({ err: error }, 'storage account check failed');
        this.accountCache = { at: now, value: { account: null, quota: null }, connected: false };
      }
    }
    return {
      driver: this.driver.kind,
      state: this.state,
      connected: this.accountCache.connected,
      ...this.accountCache.value,
      message: this.message ?? (this.problems.length ? this.problems.join('. ') : null),
      queueDepth: this.depth,
      pendingOperations: this.pending ? 1 : 0,
      lastWriteAt: this.lastWriteAt,
      lastSnapshotAt: this.lastSnapshotAt,
      startedAt: this.startedAt,
      records: this.counts(),
      recoveryLog: this.all('recoveryLog')
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 20),
    };
  }
}
