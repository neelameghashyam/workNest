import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { sha256 } from '../../lib/crypto';
import { DriverError, type FileMeta, type NewFile, type StorageDriver } from './types';

/** Stores the same folder structure on disk. For development only. */
export class LocalDiskDriver implements StorageDriver {
  readonly kind = 'local-disk';
  constructor(private readonly root: string) {}

  private resolve(id: string): string {
    const full = path.resolve(this.root, id);
    if (!full.startsWith(this.root + path.sep))
      throw new DriverError('fatal', 'Path outside the data folder');
    return full;
  }

  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof DriverError) throw error;
      const code = (error as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') throw new DriverError('not-found', 'File not found', { cause: error });
      if (code === 'ENOSPC') throw new DriverError('full', 'Disk is full', { cause: error });
      // Windows briefly locks files while virus scanners or indexers read them.
      const transient = ['EBUSY', 'EPERM', 'EACCES', 'EMFILE'].includes(code ?? '');
      throw new DriverError(transient ? 'transient' : 'fatal', (error as Error).message, { cause: error });
    }
  }

  async init(folders: readonly string[]) {
    await this.guard(async () => {
      for (const folder of folders) await fs.mkdir(this.resolve(folder), { recursive: true });
    });
  }

  async allocate(folder: string, name: string) {
    return `${folder}/${name}`;
  }

  private async meta(id: string): Promise<FileMeta> {
    const full = this.resolve(id);
    const [content, info] = await Promise.all([fs.readFile(full), fs.stat(full)]);
    return {
      id,
      name: path.posix.basename(id),
      revision: sha256(content),
      size: content.length,
      modifiedAt: info.mtime.toISOString(),
    };
  }

  list(folder: string) {
    return this.guard(async () => {
      const entries = await fs.readdir(this.resolve(folder), { withFileTypes: true });
      const files = entries.filter((e) => e.isFile() && !e.name.endsWith('.tmp'));
      const result: FileMeta[] = [];
      for (const file of files) result.push(await this.meta(`${folder}/${file.name}`));
      return result;
    });
  }

  async stat(id: string) {
    try {
      return await this.guard(() => this.meta(id));
    } catch (error) {
      if (error instanceof DriverError && error.kind === 'not-found') return null;
      throw error;
    }
  }

  read(id: string) {
    return this.guard(() => fs.readFile(this.resolve(id)));
  }

  put(file: NewFile) {
    return this.guard(async () => {
      const full = this.resolve(file.id);
      const temporary = `${full}.${randomBytes(6).toString('hex')}.tmp`;
      try {
        await fs.writeFile(temporary, file.content, { flush: true });
        await fs.rename(temporary, full);
      } catch (error) {
        await fs.rm(temporary, { force: true });
        throw error;
      }
      return this.meta(file.id);
    });
  }

  remove(id: string) {
    return this.guard(() => fs.rm(this.resolve(id), { force: true }));
  }

  async account() {
    return { account: null, quota: null };
  }
  describe() {
    return { root: this.root };
  }
}
