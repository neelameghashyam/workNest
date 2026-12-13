import { Readable } from 'node:stream';
import { drive_v3 } from '@googleapis/drive';
import { OAuth2Client } from 'google-auth-library';
import {
  DriverError,
  type DriverAccount,
  type FileMeta,
  type NewFile,
  type StorageDriver,
} from '../storage/types';
import { toDriverError } from './errors';

/** Access to files this app created, and to nothing else in the Drive. */
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const FOLDER = 'application/vnd.google-apps.folder';
const FILE_FIELDS = 'id,name,size,md5Checksum,headRevisionId,modifiedTime,trashed';
/** Folders carry their path as a private property, so renaming or moving them in Drive does no harm. */
const PATH_PROPERTY = 'worknestPath';
const ROOT_PROPERTY = 'worknestRoot';
/** Google recommends a resumable upload above this size. */
const SIMPLE_UPLOAD_BYTES = 5 * 1024 * 1024;
const ID_BATCH = 100;
/** A file that was moved to the trash meanwhile comes back when it is written again. */
const RESTORE = { trashed: false };

export interface GoogleDriveOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  rootName: string;
  /** Other addresses, for tests. */
  rootUrl?: string;
  tokenUrl?: string;
}

/**
 * Keeps the files in a folder of the owner's Google Drive. The credentials belong to this driver alone:
 * they come from the server's configuration and are unrelated to how people sign in.
 */
export class GoogleDriveDriver implements StorageDriver {
  readonly kind = 'google-drive';
  private readonly auth: OAuth2Client;
  private readonly drive: drive_v3.Drive;
  private readonly folders = new Map<string, string>();
  /** Ids given out during `init`, so that repeating it after a lost answer creates nothing twice. */
  private readonly planned = new Map<string, string>();
  /** Files that exist, as far as we have seen. Decides between creating and updating. */
  private readonly known = new Set<string>();
  private readonly ids: string[] = [];
  private refill: Promise<void> | null = null;

  constructor(private readonly options: GoogleDriveOptions) {
    this.auth = new OAuth2Client({
      clientId: options.clientId,
      clientSecret: options.clientSecret,
      credentials: { refresh_token: options.refreshToken },
      ...(options.tokenUrl ? { endpoints: { oauth2TokenUrl: options.tokenUrl } } : {}),
    });
    this.drive = new drive_v3.Drive({
      auth: this.auth,
      // Repeating requests is up to the storage service, which knows what is safe to repeat.
      retry: false,
      timeout: 60_000,
      ...(options.rootUrl ? { rootUrl: options.rootUrl } : {}),
    });
  }

  private async guard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      // The next attempt asks for a new access token. If access was withdrawn, that request says so.
      if ((error as { status?: number }).status === 401)
        this.auth.setCredentials({ refresh_token: this.options.refreshToken });
      throw toDriverError(error);
    }
  }

  // ── Folders ──────────────────────────────────────────────────────────────

  init(paths: readonly string[]): Promise<void> {
    return this.guard(async () => {
      const root = await this.ensureFolder('', this.options.rootName, undefined, await this.findRoot());
      const existing = await this.findFolders(root);
      for (const path of paths) {
        const at = path.lastIndexOf('/');
        const parent = at < 0 ? root : this.folderId(path.slice(0, at));
        await this.ensureFolder(path, path.slice(at + 1), parent, existing.get(path));
      }
    });
  }

  private folderId(path: string): string {
    const id = this.folders.get(path);
    if (!id) throw new DriverError('fatal', `Unknown folder ${path}`);
    return id;
  }

  private async findRoot(): Promise<string | undefined> {
    const name = escapeQuery(this.options.rootName);
    const found = await this.search(
      `mimeType = '${FOLDER}' and appProperties has { key='${ROOT_PROPERTY}' and value='${name}' }`,
    );
    const usable = found.find((f) => !f.trashed);
    // Starting over with an empty workspace would look like data loss, so this needs a decision.
    if (!usable && found.length)
      throw new DriverError(
        'fatal',
        `The folder "${this.options.rootName}" is in the trash of Google Drive. Restore it, or delete it for good to start over.`,
      );
    return usable?.id ?? undefined;
  }

  private async findFolders(rootId: string): Promise<Map<string, string>> {
    const found = await this.search(
      `mimeType = '${FOLDER}' and appProperties has { key='${ROOT_PROPERTY}Id' and value='${rootId}' }`,
    );
    const result = new Map<string, string>();
    const trashed: string[] = [];
    for (const { id, appProperties, trashed: gone } of found) {
      const path = appProperties?.[PATH_PROPERTY];
      if (!path || !id) continue;
      if (gone) trashed.push(path);
      else if (!result.has(path)) result.set(path, id);
    }
    const missing = trashed.filter((path) => !result.has(path));
    if (missing.length)
      throw new DriverError(
        'fatal',
        `These Worknest folders are in the trash of Google Drive and have to be restored: ${missing.join(', ')}`,
      );
    return result;
  }

  private async ensureFolder(
    path: string,
    name: string,
    parent: string | undefined,
    existing: string | undefined,
  ): Promise<string> {
    let id = existing ?? this.planned.get(path);
    if (!existing) {
      id ??= await this.nextId();
      this.planned.set(path, id);
      const appProperties: Record<string, string> = parent
        ? { [PATH_PROPERTY]: path, [`${ROOT_PROPERTY}Id`]: this.folderId('') }
        : { [ROOT_PROPERTY]: this.options.rootName };
      const create = () =>
        this.drive.files.create({
          requestBody: {
            id: id!,
            name,
            mimeType: FOLDER,
            appProperties,
            ...(parent ? { parents: [parent] } : {}),
          },
          fields: 'id',
        });
      // The id was reserved by us, so "already exists" means that an earlier attempt went through.
      await fallback<unknown>(create, 409, () => Promise.resolve());
    }
    this.folders.set(path, id!);
    return id!;
  }

  // ── Files ────────────────────────────────────────────────────────────────

  allocate(): Promise<string> {
    return this.guard(() => this.nextId());
  }

  private async nextId(): Promise<string> {
    while (!this.ids.length) {
      this.refill ??= this.drive.files
        .generateIds({ count: ID_BATCH, space: 'drive', type: 'files' })
        .then(({ data }) => void this.ids.push(...(data.ids ?? [])))
        .finally(() => (this.refill = null));
      await this.refill;
    }
    return this.ids.pop()!;
  }

  list(folder: string): Promise<FileMeta[]> {
    return this.guard(async () => {
      const parent = this.folderId(folder);
      const files = await this.search(
        `'${parent}' in parents and mimeType != '${FOLDER}' and trashed = false`,
      );
      for (const { id } of files) if (id) this.known.add(id);
      return files.map(toMeta);
    });
  }

  /** All results, oldest first, so that every start picks the same one if something exists twice. */
  private async search(q: string): Promise<drive_v3.Schema$File[]> {
    const files: drive_v3.Schema$File[] = [];
    let pageToken: string | undefined;
    do {
      const { data } = await this.drive.files.list({
        q,
        spaces: 'drive',
        pageSize: 1000,
        orderBy: 'createdTime',
        fields: `nextPageToken,incompleteSearch,files(${FILE_FIELDS},appProperties)`,
        ...(pageToken ? { pageToken } : {}),
      });
      if (data.incompleteSearch) throw new DriverError('transient', 'Google Drive: incomplete search');
      files.push(...(data.files ?? []));
      pageToken = data.nextPageToken ?? undefined;
    } while (pageToken);
    return files;
  }

  async stat(id: string): Promise<FileMeta | null> {
    try {
      const { data } = await this.guard(() => this.drive.files.get({ fileId: id, fields: FILE_FIELDS }));
      return data.trashed ? null : toMeta(data);
    } catch (error) {
      if (error instanceof DriverError && error.kind === 'not-found') return null;
      throw error;
    }
  }

  read(id: string): Promise<Buffer> {
    return this.guard(async () => {
      const { data } = await this.drive.files.get(
        { fileId: id, alt: 'media' },
        { responseType: 'arraybuffer' },
      );
      return Buffer.from(data as unknown as ArrayBuffer);
    });
  }

  put(file: NewFile): Promise<FileMeta> {
    return this.guard(async () => {
      const send = file.content.length > SIMPLE_UPLOAD_BYTES ? this.sendLarge : this.sendSmall;
      const create = () => send.call(this, file, true);
      const update = () => send.call(this, file, false);
      // Either guess can be wrong after a lost answer or a change made in Drive itself.
      const saved = this.known.has(file.id)
        ? await fallback(update, 404, create)
        : await fallback(create, 409, update);
      const meta = confirmed(saved, file);
      this.known.add(file.id);
      return meta;
    });
  }

  private newFile(file: NewFile): drive_v3.Schema$File {
    return { id: file.id, name: file.name, mimeType: file.mimeType, parents: [this.folderId(file.folder)] };
  }

  private async sendSmall(file: NewFile, isNew: boolean): Promise<drive_v3.Schema$File> {
    const media = { mimeType: file.mimeType, body: Readable.from([file.content]) };
    // The library applies the address given to the client to everything except uploads.
    const options = this.options.rootUrl ? { rootUrl: this.options.rootUrl } : {};
    const { data } = isNew
      ? await this.drive.files.create(
          { requestBody: this.newFile(file), media, fields: FILE_FIELDS },
          options,
        )
      : await this.drive.files.update(
          { fileId: file.id, requestBody: RESTORE, media, fields: FILE_FIELDS },
          options,
        );
    return data;
  }

  /** Announces the file first and sends the content after, which has no size limit that matters here. */
  private async sendLarge(file: NewFile, isNew: boolean): Promise<drive_v3.Schema$File> {
    const base = `${this.options.rootUrl ?? 'https://www.googleapis.com'}/upload/drive/v3/files`;
    const session = await this.auth.request({
      method: isNew ? 'POST' : 'PATCH',
      url: `${isNew ? base : `${base}/${encodeURIComponent(file.id)}`}?uploadType=resumable&fields=${encodeURIComponent(FILE_FIELDS)}`,
      data: isNew ? this.newFile(file) : RESTORE,
      headers: {
        'X-Upload-Content-Type': file.mimeType,
        'X-Upload-Content-Length': String(file.content.length),
      },
      retry: false,
      timeout: 60_000,
    });
    const location = session.headers.get('location');
    if (!location) throw new DriverError('transient', 'Google Drive: no upload address');
    const { data } = await this.auth.request<drive_v3.Schema$File>({
      method: 'PUT',
      url: location,
      data: file.content,
      headers: { 'Content-Type': file.mimeType },
      retry: false,
      timeout: 300_000,
    });
    return data;
  }

  async remove(id: string): Promise<void> {
    this.known.delete(id);
    try {
      await this.guard(() => this.drive.files.delete({ fileId: id }));
    } catch (error) {
      if (!(error instanceof DriverError && error.kind === 'not-found')) throw error;
    }
  }

  // ── Account ──────────────────────────────────────────────────────────────

  account(): Promise<DriverAccount> {
    return this.guard(async () => {
      const { data } = await this.drive.about.get({ fields: 'user(emailAddress),storageQuota(limit,usage)' });
      const quota = data.storageQuota;
      return {
        account: data.user?.emailAddress ?? null,
        quota: quota
          ? { usedBytes: Number(quota.usage ?? 0), limitBytes: quota.limit ? Number(quota.limit) : null }
          : null,
      };
    });
  }

  describe() {
    return { rootName: this.options.rootName, folders: Object.fromEntries(this.folders) };
  }
}

async function fallback<T>(first: () => Promise<T>, status: number, second: () => Promise<T>): Promise<T> {
  try {
    return await first();
  } catch (error) {
    if ((error as { status?: number }).status === status) return second();
    throw error;
  }
}
const escapeQuery = (text: string) => text.replaceAll('\\', '\\\\').replaceAll("'", "\\'");

function toMeta(file: drive_v3.Schema$File): FileMeta {
  return {
    id: file.id!,
    name: file.name ?? '',
    // The checksum only depends on the content, so repeating a write after a lost answer changes nothing.
    revision: file.md5Checksum ?? file.headRevisionId ?? file.modifiedTime ?? '',
    size: Number(file.size ?? 0),
    modifiedAt: file.modifiedTime ?? '',
  };
}

/** A write only counts when Drive reports the size that was sent. */
function confirmed(saved: drive_v3.Schema$File, file: NewFile): FileMeta {
  const meta = toMeta(saved);
  if (meta.id !== file.id || meta.size !== file.content.length)
    throw new DriverError('transient', 'Google Drive did not confirm the whole file');
  return meta;
}
