import type { CollectionName, RecordTypes, SystemName, SystemRecords } from '@worknest/shared';
import type { StoreName } from './layout';

export interface ReadStore {
  get<C extends CollectionName>(collection: C, id: string | null | undefined): RecordTypes[C] | undefined;
  all<C extends CollectionName>(collection: C): RecordTypes[C][];
  system<N extends SystemName>(name: N): SystemRecords[N] | undefined;
}

/** Changes staged by one operation. Reads see its own writes; nothing is saved until it commits. */
export class Transaction implements ReadStore {
  readonly staged = new Map<StoreName, Map<string, { value: unknown } | null>>();

  constructor(
    private readonly base: ReadStore,
    readonly now: string,
  ) {}

  get<C extends CollectionName>(collection: C, id: string | null | undefined): RecordTypes[C] | undefined {
    if (!id) return undefined;
    const change = this.staged.get(collection)?.get(id);
    if (change !== undefined) return change ? (change.value as RecordTypes[C]) : undefined;
    return this.base.get(collection, id);
  }

  all<C extends CollectionName>(collection: C): RecordTypes[C][] {
    const changes = this.staged.get(collection);
    const base = this.base.all(collection);
    if (!changes?.size) return base;
    const merged = base.filter((record) => !changes.has(record.id));
    for (const change of changes.values()) if (change) merged.push(change.value as RecordTypes[C]);
    return merged;
  }

  system<N extends SystemName>(name: N): SystemRecords[N] | undefined {
    const change = this.staged.get('system')?.get(name);
    return change ? (change.value as SystemRecords[N]) : this.base.system(name);
  }

  put<C extends CollectionName>(collection: C, record: RecordTypes[C]): RecordTypes[C] {
    this.stage(collection, record.id, { value: record });
    return record;
  }
  delete(collection: CollectionName, id: string): void {
    this.stage(collection, id, null);
  }
  putSystem<N extends SystemName>(name: N, value: SystemRecords[N]): SystemRecords[N] {
    this.stage('system', name, { value });
    return value;
  }

  /** Runs one part of the operation. When it throws, nothing of that part stays, and the rest can go on. */
  part<T>(work: (tx: Transaction) => T): T {
    const inner = new Transaction(this, this.now);
    const result = work(inner);
    for (const [store, changes] of inner.staged)
      for (const [id, change] of changes) this.stage(store, id, change);
    return result;
  }

  private stage(store: StoreName, id: string, change: { value: unknown } | null) {
    let changes = this.staged.get(store);
    if (!changes) this.staged.set(store, (changes = new Map()));
    changes.set(id, change);
  }
}
