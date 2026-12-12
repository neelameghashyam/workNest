import { DriverError, type FileMeta, type NewFile, type StorageDriver } from './types';

type Operation = 'init' | 'allocate' | 'list' | 'stat' | 'read' | 'put' | 'remove';
interface Fault {
  when: (operation: Operation, target: string) => boolean;
  error: () => Error;
  times: number;
  /** When true the operation takes effect and only its response is lost. */
  afterEffect: boolean;
}

interface StoredFile extends FileMeta {
  folder: string;
  content: Buffer;
}

/** In-process driver for tests. Can simulate outages, quota errors and lost responses. */
export class MemoryDriver implements StorageDriver {
  readonly kind = 'memory';
  readonly files = new Map<string, StoredFile>();
  readonly calls: { operation: Operation; target: string }[] = [];
  private faults: Fault[] = [];
  private counter = 0;

  failWhen(
    when: Fault['when'],
    options: { times?: number; error?: () => Error; afterEffect?: boolean } = {},
  ): void {
    this.faults.push({
      when,
      times: options.times ?? Infinity,
      error: options.error ?? (() => new DriverError('transient', 'Simulated outage')),
      afterEffect: options.afterEffect ?? false,
    });
  }
  heal(): void {
    this.faults = [];
  }
  inFolder(folder: string) {
    return [...this.files.values()].filter((f) => f.folder === folder);
  }
  json(folder: string, name: string): unknown {
    const file = this.inFolder(folder).find((f) => f.name === name);
    return file ? JSON.parse(file.content.toString('utf8')) : undefined;
  }
  /** Changes a file behind the service's back, as someone editing Drive directly would. */
  tamper(folder: string, name: string, change: (value: never) => unknown): void {
    const file = this.inFolder(folder).find((f) => f.name === name)!;
    file.content = Buffer.from(JSON.stringify(change(JSON.parse(file.content.toString('utf8')) as never)));
    file.revision = `r${++this.counter}`;
  }

  private async run<T>(operation: Operation, target: string, effect: () => T): Promise<T> {
    this.calls.push({ operation, target });
    await new Promise((resolve) => setImmediate(resolve));
    const fault = this.faults.find((f) => f.times > 0 && f.when(operation, target));
    if (fault) {
      fault.times--;
      if (fault.afterEffect) effect();
      throw fault.error();
    }
    return effect();
  }

  private meta({ id, name, revision, size, modifiedAt }: StoredFile): FileMeta {
    return { id, name, revision, size, modifiedAt };
  }

  init() {
    return this.run('init', '', () => undefined);
  }
  allocate(folder: string, name: string) {
    return this.run('allocate', `${folder}/${name}`, () => `file${++this.counter}`);
  }
  list(folder: string) {
    return this.run('list', folder, () => this.inFolder(folder).map((f) => this.meta(f)));
  }
  stat(id: string) {
    return this.run('stat', this.path(id), () => {
      const file = this.files.get(id);
      return file ? this.meta(file) : null;
    });
  }
  read(id: string) {
    return this.run('read', this.path(id), () => {
      const file = this.files.get(id);
      if (!file) throw new DriverError('not-found', id);
      return file.content;
    });
  }
  put(file: NewFile) {
    return this.run('put', `${file.folder}/${file.name}`, () => {
      const stored: StoredFile = {
        id: file.id,
        folder: file.folder,
        name: file.name,
        content: file.content,
        size: file.content.length,
        revision: `r${++this.counter}`,
        modifiedAt: new Date().toISOString(),
      };
      this.files.set(file.id, stored);
      return this.meta(stored);
    });
  }
  remove(id: string) {
    return this.run('remove', this.path(id), () => void this.files.delete(id));
  }
  async account() {
    return { account: null, quota: null };
  }
  describe() {
    return {};
  }
  private path(id: string) {
    const file = this.files.get(id);
    return file ? `${file.folder}/${file.name}` : id;
  }
}
