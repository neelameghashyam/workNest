import { AppError } from '../../lib/errors';

export interface FileMeta {
  id: string;
  name: string;
  /** Opaque value that changes whenever the content changes. */
  revision: string;
  size: number;
  modifiedAt: string;
}

export interface NewFile {
  id: string;
  folder: string;
  name: string;
  mimeType: string;
  content: Buffer;
}

export interface DriverAccount {
  account: string | null;
  quota: { usedBytes: number; limitBytes: number | null } | null;
}

/**
 * Minimal file store. Implementations map their failures to `DriverError` so the
 * service can tell apart what is worth retrying.
 */
export interface StorageDriver {
  readonly kind: 'google-drive' | 'local-disk' | 'memory';
  init(folders: readonly string[]): Promise<void>;
  /** Reserves the id a new file will have, so a create can be repeated without duplicating the file. */
  allocate(folder: string, name: string): Promise<string>;
  list(folder: string): Promise<FileMeta[]>;
  stat(id: string): Promise<FileMeta | null>;
  read(id: string): Promise<Buffer>;
  /** Creates the file, or replaces its content when a file with this id already exists. */
  put(file: NewFile): Promise<FileMeta>;
  /** Succeeds when the file is already gone. */
  remove(id: string): Promise<void>;
  account(): Promise<DriverAccount>;
  /** Details written to system/storage-manifest.json. */
  describe(): Record<string, unknown>;
}

export type DriverErrorKind = 'transient' | 'not-found' | 'auth' | 'full' | 'fatal';

export class DriverError extends Error {
  constructor(
    readonly kind: DriverErrorKind,
    message: string,
    options?: { cause?: unknown; retryAfterMs?: number },
  ) {
    super(message, { cause: options?.cause });
    this.name = 'DriverError';
    this.retryAfterMs = options?.retryAfterMs;
  }
  readonly retryAfterMs: number | undefined;
}

const REASONS: Record<DriverErrorKind, string> = {
  transient: 'Storage is not responding right now. Nothing was saved, so try again in a moment.',
  'not-found': 'A stored file is missing. Nothing was saved.',
  auth: 'Worknest has lost access to its storage account. The owner needs to reconnect it.',
  full: 'The storage account is full. Nothing was saved.',
  fatal: 'Storage rejected the change. Nothing was saved.',
};

export class StorageUnavailableError extends AppError {
  constructor(cause: unknown) {
    super(503, 'STORAGE_UNAVAILABLE', REASONS[cause instanceof DriverError ? cause.kind : 'transient']);
    this.cause = cause;
  }
}

/** The change is safely journaled but not fully applied. It completes by itself; repeating it would duplicate it. */
export class WriteDeferredError extends AppError {
  constructor(cause: unknown) {
    super(
      503,
      'WRITE_DEFERRED',
      'Your change was recorded and will finish automatically once storage recovers. Do not submit it again.',
    );
    this.cause = cause;
  }
}

export class WritesPausedError extends AppError {
  constructor(cause: unknown) {
    super(
      503,
      'WRITES_PAUSED',
      'Storage is recovering from an interruption. Changes are paused for a moment.',
    );
    this.cause = cause;
  }
}

export class StorageConflictError extends AppError {
  constructor(files: string[]) {
    super(
      409,
      'STORAGE_CONFLICT',
      'The stored data changed outside Worknest. The latest version was loaded, so review it and try again.',
      { files },
    );
  }
}
