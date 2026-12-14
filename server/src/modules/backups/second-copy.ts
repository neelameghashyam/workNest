import fs from 'node:fs/promises';
import path from 'node:path';
import type { Attachment, BackupCopyStatus } from '@worknest/shared';
import type { AppContext } from '../../context';

/**
 * Keeps a copy of the backups and of all attached files in a folder outside the storage account.
 * Files are only ever added there. A backup is written after the files it needs, so every backup in the
 * folder is complete.
 */
const FILES = 'files';

interface Job {
  running: Promise<void> | null;
  error: string | null;
}
const jobs = new WeakMap<AppContext, Job>();
const jobOf = (ctx: AppContext) => {
  let job = jobs.get(ctx);
  if (!job) jobs.set(ctx, (job = { running: null, error: null }));
  return job;
};

const list = async (folder: string) =>
  new Set(
    await fs.readdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [] as string[];
      throw error;
    }),
  );

/** Ends up either complete or not at all, also when the disk is full or the computer is switched off. */
async function addFile(target: string, content: Buffer) {
  const draft = `${target}.part`;
  await fs.writeFile(draft, content);
  await fs.rename(draft, target);
}

/** The stored type comes from the extension, so it is kept. Everything else in the name is our own id. */
const fileNameOf = (attachment: Attachment) =>
  `${attachment.id}${/\.[a-z0-9]{1,8}$/.exec(attachment.fileName.toLowerCase())?.[0] ?? ''}`;

export interface CopySource {
  backups: () => Promise<{ name: string; read: () => Promise<Buffer> }[]>;
  attachmentsIn: (backup: Buffer) => Attachment[];
  readAttachment: (attachment: Attachment) => Promise<Buffer | null>;
  /** File names of copies that are too old. */
  outdated: (names: string[]) => string[];
}

/** Copies whatever is not there yet. Safe to call at any time; runs once at a time. */
export function copyBackups(ctx: AppContext, source: CopySource): Promise<void> {
  const root = ctx.env.backupCopyDir;
  if (!root) return Promise.resolve();
  const job = jobOf(ctx);
  job.running ??= run(ctx, root, source)
    .then(
      () => {
        job.error = null;
      },
      (error: unknown) => {
        job.error = error instanceof Error ? error.message : 'Unknown problem';
        ctx.logger.error({ err: error }, 'second backup copy failed');
      },
    )
    .finally(() => {
      job.running = null;
    });
  return job.running;
}

async function run(ctx: AppContext, root: string, source: CopySource) {
  const files = path.join(root, FILES);
  await fs.mkdir(files, { recursive: true });
  const copied = await list(root);
  const present = await list(files);
  for (const backup of await source.backups()) {
    if (copied.has(backup.name)) continue;
    const content = await backup.read();
    for (const attachment of source.attachmentsIn(content)) {
      const name = fileNameOf(attachment);
      if (present.has(name)) continue;
      const file = await source.readAttachment(attachment);
      if (!file) continue;
      await addFile(path.join(files, name), file);
      present.add(name);
    }
    await addFile(path.join(root, backup.name), content);
    copied.add(backup.name);
  }
  for (const name of source.outdated([...copied])) await fs.rm(path.join(root, name), { force: true });
  ctx.logger.info({ backups: copied.size, files: present.size }, 'second backup copy is up to date');
}

/** A file from the copy, when it is there and complete. */
export async function readCopiedFile(ctx: AppContext, attachment: Attachment): Promise<Buffer | null> {
  if (!ctx.env.backupCopyDir) return null;
  const target = path.join(ctx.env.backupCopyDir, FILES, fileNameOf(attachment));
  const content = await fs.readFile(target).catch(() => null);
  return content?.length === attachment.size ? content : null;
}
export async function hasCopiedFile(ctx: AppContext, attachment: Attachment): Promise<boolean> {
  if (!ctx.env.backupCopyDir) return false;
  const target = path.join(ctx.env.backupCopyDir, FILES, fileNameOf(attachment));
  const info = await fs.stat(target).catch(() => null);
  return info?.size === attachment.size;
}

export async function copyStatus(
  ctx: AppContext,
  createdAt: (name: string) => string | null,
): Promise<BackupCopyStatus> {
  const folder = ctx.env.backupCopyDir;
  if (!folder) return { folder: null, backups: 0, newest: null, running: false, error: null };
  const job = jobOf(ctx);
  let times: string[] = [];
  let { error } = job;
  try {
    times = [...(await list(folder))].flatMap((name) => createdAt(name) ?? []).sort();
  } catch (problem) {
    error ??= (problem as Error).message;
  }
  return {
    folder,
    backups: times.length,
    newest: times.at(-1) ?? null,
    running: job.running !== null,
    error,
  };
}
