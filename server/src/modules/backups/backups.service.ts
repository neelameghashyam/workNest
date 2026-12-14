import {
  ATTACHMENT_TYPES,
  BACKUP_KINDS,
  RECORD_SCHEMAS,
  SCHEMA_VERSION,
  SYSTEM_SCHEMAS,
  todayIn,
  type ActivitySegment,
  type Attachment,
  type BackupCopyStatus,
  type BackupKind,
  type BackupListItem,
  type BackupMeta,
  type CollectionName,
  type ImportedBackup,
  type MemberRecord,
  type RecordTypes,
  type RestorePreview,
  type SystemRecords,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import { ATTACHMENT_FILES, BACKUP_FOLDERS } from '../../integrations/storage/layout';
import type { ReadStore, Transaction } from '../../integrations/storage/transaction';
import { mapLimit } from '../../lib/async';
import { newId, sha256 } from '../../lib/crypto';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { getConfig, getWorkspace } from '../settings/settings.service';
import { openArchive, writeArchive } from './archive';
import { copyBackups, copyStatus, hasCopiedFile, readCopiedFile } from './second-copy';

/**
 * Sessions, invitations and the recovery log are left out on purpose: restoring them would bring
 * back access that has since been taken away.
 */
const INCLUDED = [
  'members',
  'projects',
  'issues',
  'sprints',
  'comments',
  'worklogs',
  'attachments',
  'trash',
  'notifications',
  'activity',
] as const satisfies CollectionName[];
/** Replaced as a whole by a restore. Members and activity are merged instead. */
const REPLACED = [
  'projects',
  'issues',
  'sprints',
  'comments',
  'worklogs',
  'attachments',
  'trash',
  'notifications',
] as const satisfies CollectionName[];

const KEEP: Partial<Record<BackupKind, number>> = { DAILY: 14, PRE_RESTORE: 5 };
const FORMAT = 'worknest-backup';

type Included = (typeof INCLUDED)[number];
/** Backups made before there was a trash do not have that part. */
type Optional = 'trash';
type BackupData = { [K in Exclude<Included, Optional>]: RecordTypes[K][] } & {
  [K in Optional]?: RecordTypes[K][];
} & { system: SystemRecords };
export interface BackupFile {
  format: typeof FORMAT;
  meta: BackupMeta;
  data: BackupData;
}

/** The parts this backup has. */
const partsOf = (file: BackupFile) => INCLUDED.filter((name) => file.data[name] !== undefined);
const recordsOf = <C extends Included>(file: BackupFile, name: C) =>
  (file.data[name] ?? []) as RecordTypes[C][];

/** Every attached file a backup refers to, including those of deleted issues. */
const attachmentsOf = (data: BackupData): Attachment[] => [
  ...data.attachments,
  ...(data.trash ?? []).flatMap((entry) => entry.attachments),
];

const checksumOf = (value: unknown) => sha256(JSON.stringify(value));
const sealMeta = ({ checksum: _checksum, ...meta }: BackupMeta) => checksumOf(meta);

// ── Creating ───────────────────────────────────────────────────────────────

function collect(store: ReadStore): BackupData {
  const entries = INCLUDED.map((name) => [name, [...store.all(name)].sort((a, b) => (a.id < b.id ? -1 : 1))]);
  return {
    system: { workspace: getWorkspace(store), 'app-config': getConfig(store) },
    ...(Object.fromEntries(entries) as Omit<BackupData, 'system'>),
  };
}

const folderFor = (kind: BackupKind) => (kind === 'DAILY' ? BACKUP_FOLDERS.daily : BACKUP_FOLDERS.manual);
const ID_PATTERN = /^(\d{4}-\d{2}-\d{2})T(\d{2})(\d{2})(\d{2})Z-(manual|daily|pre_restore)-[a-f0-9]{8}$/;

export async function createBackup(
  ctx: AppContext,
  kind: BackupKind,
  actor: MemberRecord | null,
): Promise<BackupMeta> {
  // Running inside the write queue guarantees the copy is not taken halfway through another change.
  const { data, at } = await ctx.storage.transact('read for backup', (tx) => ({
    data: collect(tx),
    at: tx.now,
  }));
  const id = `${at.slice(0, 19).replaceAll(':', '')}Z-${kind.toLowerCase()}-${sha256(newId('bkp')).slice(0, 8)}`;
  const meta: BackupMeta = {
    id,
    kind,
    workspaceId: data.system.workspace.id,
    workspaceName: data.system.workspace.name,
    schemaVersion: SCHEMA_VERSION,
    createdAt: at,
    createdBy: actor?.id ?? null,
    counts: Object.fromEntries(INCLUDED.map((name) => [name, data[name]?.length ?? 0])),
    checksums: Object.fromEntries(Object.entries(data).map(([name, value]) => [name, checksumOf(value)])),
    checksum: '',
  };
  meta.checksum = sealMeta(meta);
  const file: BackupFile = { format: FORMAT, meta, data };
  await ctx.storage.saveFile(
    folderFor(kind),
    `${id}.json`,
    Buffer.from(JSON.stringify(file)),
    'application/json',
  );

  if (actor)
    await ctx.storage.transact('record backup', (tx) =>
      recordActivity(tx, { actorId: actor.id, type: 'BACKUP_CREATED', summary: 'created a backup' }),
    );
  await prune(ctx, kind);
  // Runs on its own. The backup is complete without it, and a problem shows on the backups page.
  if (kind !== 'PRE_RESTORE') void updateSecondCopy(ctx);
  return meta;
}

interface StoredBackup extends BackupListItem {
  fileId: string;
}

async function stored(ctx: AppContext): Promise<StoredBackup[]> {
  const folders = await Promise.all(Object.values(BACKUP_FOLDERS).map((f) => ctx.storage.listFiles(f)));
  return folders
    .flat()
    .flatMap((file) => {
      const id = file.name.replace(/\.json$/, '');
      const createdAt = createdAtOf(id);
      const kind = ID_PATTERN.exec(id)?.[5];
      if (!createdAt) return [];
      return [
        {
          id,
          fileId: file.id,
          kind: BACKUP_KINDS.find((k) => k.toLowerCase() === kind)!,
          createdAt,
          sizeBytes: file.size,
        },
      ];
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const listBackups = async (ctx: AppContext): Promise<BackupListItem[]> =>
  (await stored(ctx)).map(({ fileId: _fileId, ...item }) => item);

async function prune(ctx: AppContext, kind: BackupKind) {
  const keep = KEEP[kind];
  if (!keep) return;
  const outdated = (await stored(ctx)).filter((b) => b.kind === kind).slice(keep);
  for (const backup of outdated) await ctx.storage.removeFile(backup.fileId);
}

export async function readBackup(ctx: AppContext, id: string): Promise<Buffer> {
  const backup = (await stored(ctx)).find((b) => b.id === id);
  if (!backup) throw notFound('Backup');
  return ctx.storage.readFile(backup.fileId);
}

/** The backup together with all attached files as one zip file. */
export async function exportArchive(ctx: AppContext, id: string): Promise<NodeJS.ReadableStream> {
  const content = await readBackup(ctx, id);
  const { file, problems } = validateBackup(content);
  if (!file) throw badRequest(problems[0] ?? 'Invalid backup', 'INVALID_BACKUP', { problems });
  const located = await locateFiles(ctx, file);
  const available = attachmentsOf(file.data).filter((a) => located.has(a.id));
  const missing = attachmentsOf(file.data).filter((a) => !located.has(a.id));
  return writeArchive(
    content,
    available,
    missing.map((a) => a.id),
    async (a) => {
      const where = located.get(a.id)!;
      const found = where === IN_COPY ? await readCopiedFile(ctx, a) : await ctx.storage.readFile(where);
      if (!found) throw new Error(`The file of ${a.id} is gone`);
      return found;
    },
  );
}

// ── Second copy ────────────────────────────────────────────────────────────

const createdAtOf = (id: string) => {
  const [, date, h, m, s] = ID_PATTERN.exec(id) ?? [];
  return date ? `${date}T${h}:${m}:${s}.000Z` : null;
};

/** Brings the folder outside the storage account up to date. Never fails; problems are kept for the status. */
export function updateSecondCopy(ctx: AppContext): Promise<void> {
  let present: Map<string, string> | null = null;
  return copyBackups(ctx, {
    backups: async () =>
      (await stored(ctx))
        .filter((b) => b.kind !== 'PRE_RESTORE')
        .map(({ id, fileId }) => ({ name: `${id}.json`, read: () => ctx.storage.readFile(fileId) })),
    attachmentsIn: (content) => {
      const { file } = validateBackup(content);
      return file ? attachmentsOf(file.data) : [];
    },
    readAttachment: async (attachment) => {
      present ??= await storedFiles(ctx);
      const fileId = present.get(attachment.fileId) ?? present.get(attachment.id);
      return fileId ? ctx.storage.readFile(fileId) : null;
    },
    outdated: (names) =>
      names
        .filter((name) => name.endsWith('.json') && ID_PATTERN.exec(name.slice(0, -5))?.[5] === 'daily')
        .sort()
        .reverse()
        .slice(KEEP.DAILY),
  });
}
export const secondCopyStatus = (ctx: AppContext): Promise<BackupCopyStatus> =>
  copyStatus(ctx, (name) => (name.endsWith('.json') ? createdAtOf(name.slice(0, -5)) : null));

export async function deleteBackup(ctx: AppContext, id: string): Promise<void> {
  const backup = (await stored(ctx)).find((b) => b.id === id);
  if (!backup) throw notFound('Backup');
  await ctx.storage.removeFile(backup.fileId);
}

// ── Validating ─────────────────────────────────────────────────────────────

/** Checks structure, checksums and every single record. Returns null for `file` when it is unusable. */
export function validateBackup(content: Buffer): {
  file: BackupFile | null;
  meta: BackupMeta | null;
  problems: string[];
} {
  const problems: string[] = [];
  let file: BackupFile;
  try {
    file = JSON.parse(content.toString('utf8')) as BackupFile;
    if (file.format !== FORMAT || typeof file.meta !== 'object' || typeof file.data !== 'object')
      throw new Error();
    if (typeof file.meta.checksums !== 'object' || typeof file.meta.counts !== 'object') throw new Error();
    const isOldTrash = (name: Included) => name === 'trash' && !(name in file.meta.checksums);
    if (INCLUDED.some((name) => !Array.isArray(file.data[name]) && !isOldTrash(name))) throw new Error();
    if (!file.data.system) throw new Error();
  } catch {
    return { file: null, meta: null, problems: ['This is not a Worknest backup, or it is damaged.'] };
  }
  const { meta, data } = file;
  if (meta.schemaVersion !== SCHEMA_VERSION)
    problems.push(
      `The backup uses data version ${meta.schemaVersion}; this version needs ${SCHEMA_VERSION}.`,
    );
  if (sealMeta(meta) !== meta.checksum)
    problems.push('The backup details were modified after it was created.');
  const parts = partsOf(file);
  for (const name of ['system', ...parts] as const)
    if (checksumOf(data[name]) !== meta.checksums[name])
      problems.push(`The checksum of "${name}" does not match.`);
  for (const name of parts) {
    const records = recordsOf(file, name);
    if (records.length !== meta.counts[name]) problems.push(`"${name}" is incomplete.`);
    const invalid = records.filter((record) => !RECORD_SCHEMAS[name].safeParse(record).success).length;
    if (invalid) problems.push(`"${name}" contains ${invalid} invalid records.`);
    if (new Set(records.map((r) => r.id)).size !== records.length)
      problems.push(`"${name}" contains duplicate ids.`);
  }
  for (const [name, schema] of Object.entries(SYSTEM_SCHEMAS))
    if (!schema.safeParse(data.system[name as keyof SystemRecords]).success)
      problems.push(`The "${name}" settings are invalid.`);
  if (problems.length) return { file: null, meta, problems };

  const projects = new Set(data.projects.map((p) => p.id));
  if (data.issues.some((i) => !projects.has(i.projectId))) problems.push('Some issues have no project.');
  return { file: problems.length ? null : file, meta, problems };
}

/**
 * A backup normally goes back into the workspace it came from. The exception is disaster recovery:
 * the same owner may load it into a new workspace that has no projects yet.
 */
function ownershipProblem(store: ReadStore, { data }: BackupFile): string | null {
  const current = getWorkspace(store);
  const backup = data.system.workspace;
  if (backup.id === current.id) return null;
  const owner = store.get('members', current.ownerId);
  const backupOwner = data.members.find((m) => m.id === backup.ownerId);
  if (!owner || backupOwner?.googleSub !== owner.googleSub) return 'The backup belongs to another workspace.';
  if (store.all('projects').length)
    return 'The backup is from another workspace, so it can only be loaded into one without projects.';
  return null;
}

// ── Restoring ──────────────────────────────────────────────────────────────

export async function previewRestore(ctx: AppContext, id: string): Promise<RestorePreview> {
  const { file, meta, problems } = validateBackup(await readBackup(ctx, id));
  if (!file) return { valid: false, problems, warnings: [], meta, changes: [] };
  const ownership = ownershipProblem(ctx.storage, file);
  if (ownership) return { valid: false, problems: [ownership], warnings: [], meta, changes: [] };

  const changes = partsOf(file).map((collection) => {
    const current = new Map<string, unknown>(ctx.storage.all(collection).map((r) => [r.id, r]));
    const result = { collection, added: 0, changed: 0, removed: 0, unchanged: 0 };
    const merged = collection === 'members' || collection === 'activity';
    for (const record of recordsOf(file, collection)) {
      const existing = current.get(record.id);
      if (!existing) result.added++;
      else if (merged || JSON.stringify(existing) === JSON.stringify(record)) result.unchanged++;
      else result.changed++;
      current.delete(record.id);
    }
    if (merged) result.unchanged += current.size;
    else result.removed = current.size;
    return result;
  });
  const located = await locateFiles(ctx, file);
  const missing = attachmentsOf(file.data).filter((a) => !located.has(a.id)).length;
  const warnings = missing
    ? [
        `${missing} attached ${missing === 1 ? 'file is' : 'files are'} no longer there and cannot come back. If you have the download with attached files, import that first.`,
      ]
    : [];
  return { valid: true, problems: [], warnings, meta, changes };
}

/** File ids by themselves and by attachment id. Files are named after their attachment. */
async function storedFiles(ctx: AppContext): Promise<Map<string, string>> {
  const files = await ctx.storage.listFiles(ATTACHMENT_FILES);
  return new Map(
    files.flatMap((f) => [
      [f.name.replace(/\..*$/, ''), f.id],
      [f.id, f.id],
    ]),
  );
}

const IN_COPY = Symbol('second copy');
/** Where the content of each attachment is. Attachments whose file is gone are left out. */
async function locateFiles(ctx: AppContext, { data }: BackupFile) {
  const located = new Map<string, string | typeof IN_COPY>();
  const attachments = attachmentsOf(data);
  if (!attachments.length) return located;
  const present = await storedFiles(ctx);
  for (const a of attachments) {
    // Files that were imported again got a new id, but kept their name.
    const fileId = present.get(a.fileId) ?? present.get(a.id);
    if (fileId) located.set(a.id, fileId);
    else if (await hasCopiedFile(ctx, a)) located.set(a.id, IN_COPY);
  }
  return located;
}

async function storeFile(ctx: AppContext, attachment: Attachment, content: Buffer): Promise<string> {
  const extension = attachment.fileName.split('.').pop()!.toLowerCase();
  const type = Object.hasOwn(ATTACHMENT_TYPES, extension) ? ATTACHMENT_TYPES[extension] : undefined;
  if (!type || type !== attachment.mimeType)
    throw badRequest(
      `The backup contains a file of an unknown type: ${attachment.fileName}`,
      'INVALID_BACKUP',
    );
  return (await ctx.storage.saveFile(ATTACHMENT_FILES, `${attachment.id}.${extension}`, content, type)).id;
}

/** Access is never changed by a restore: current members stay as they are, unknown ones come back inactive. */
function restoreMembers(tx: Transaction, { data }: BackupFile) {
  const current = getWorkspace(tx);
  const backup = data.system.workspace;
  const adopting = backup.id !== current.id;
  for (const member of data.members) {
    if (tx.get('members', member.id)) continue;
    const isOwner = adopting && member.id === backup.ownerId;
    tx.put(
      'members',
      isOwner
        ? { ...member, role: 'OWNER', status: 'ACTIVE' }
        : { ...member, role: 'MEMBER', status: 'DEACTIVATED', deactivatedAt: member.deactivatedAt ?? tx.now },
    );
  }
  if (!adopting) return;
  for (const session of tx.all('sessions'))
    if (session.memberId === current.ownerId) tx.put('sessions', { ...session, memberId: backup.ownerId });
  tx.delete('members', current.ownerId);
}

/** The audit trail only grows: events recorded after the backup are kept. */
function restoreActivity(tx: Transaction, segments: ActivitySegment[]) {
  for (const segment of segments) {
    const existing = tx.get('activity', segment.id)?.events ?? [];
    const known = new Set(existing.map((e) => e.id));
    const missing = segment.events.filter((e) => !known.has(e.id));
    if (missing.length)
      tx.put('activity', {
        id: segment.id,
        events: [...missing, ...existing].sort((a, b) => a.at.localeCompare(b.at)),
      });
  }
}

export async function restoreBackup(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  input: { confirm: string; checksum: string },
): Promise<{ safetyBackupId: string }> {
  if (input.confirm.trim() !== getWorkspace(ctx.storage).name)
    throw badRequest('Type the workspace name exactly to confirm', 'NOT_CONFIRMED');
  const { file, problems } = validateBackup(await readBackup(ctx, id));
  if (!file) throw badRequest(problems[0] ?? 'Invalid backup', 'INVALID_BACKUP', { problems });
  if (file.meta.checksum !== input.checksum)
    throw conflict('The backup is not the one you reviewed. Preview it again.', 'BACKUP_CHANGED');
  const located = await locateFiles(ctx, file);
  // Files that only exist in the second copy go back into storage before any record refers to them.
  for (const a of attachmentsOf(file.data)) {
    if (located.get(a.id) !== IN_COPY) continue;
    const content = await readCopiedFile(ctx, a);
    if (content) located.set(a.id, await storeFile(ctx, a, content));
    else located.delete(a.id);
  }
  const withFiles = (attachments: Attachment[]) =>
    attachments.flatMap((a) => {
      const fileId = located.get(a.id);
      return typeof fileId === 'string' ? [{ ...a, fileId }] : [];
    });
  const data: BackupData = {
    ...file.data,
    attachments: withFiles(file.data.attachments),
    ...(file.data.trash && {
      trash: file.data.trash.map((entry) => ({ ...entry, attachments: withFiles(entry.attachments) })),
    }),
  };

  const safety = await createBackup(ctx, 'PRE_RESTORE', null);
  // One journaled operation: after a crash it is completed on the next start, never left half done.
  await ctx.storage.transact('restore backup', (tx) => {
    const ownership = ownershipProblem(tx, file);
    if (ownership) throw badRequest(ownership, 'INVALID_BACKUP');
    const actorId =
      file.data.system.workspace.id === getWorkspace(tx).id ? actor.id : file.data.system.workspace.ownerId;
    restoreMembers(tx, file);
    const replace = <C extends (typeof REPLACED)[number]>(collection: C) => {
      const records = (data[collection] ?? []) as RecordTypes[C][];
      const ids = new Set(records.map((r) => r.id));
      for (const { id: currentId } of tx.all(collection))
        if (!ids.has(currentId)) tx.delete(collection, currentId);
      for (const record of records) {
        if (JSON.stringify(tx.get(collection, record.id)) !== JSON.stringify(record))
          tx.put(collection, record);
      }
    };
    const parts = partsOf(file);
    for (const collection of REPLACED) if (parts.includes(collection)) replace(collection);
    if (!parts.includes('trash')) {
      // An issue that is back on the board must not be in the trash as well.
      const back = new Set(file.data.issues.map((i) => i.id));
      for (const entry of tx.all('trash')) if (back.has(entry.issueId)) tx.delete('trash', entry.id);
    }
    restoreActivity(tx, file.data.activity);
    tx.putSystem('workspace', { ...file.data.system.workspace, updatedAt: tx.now });
    tx.putSystem('app-config', file.data.system['app-config']);
    recordActivity(tx, {
      actorId,
      type: 'BACKUP_RESTORED',
      summary: `restored the backup from ${file.meta.createdAt.slice(0, 10)}`,
    });
    tx.put('recoveryLog', {
      id: newId('rec'),
      at: tx.now,
      kind: 'RESTORE_COMPLETED',
      detail: `Restored ${file.meta.id}. The previous state is in ${safety.id}.`,
    });
  });
  await ctx.storage.saveIndexes().catch((err: unknown) => ctx.logger.warn({ err }, 'indexes not saved yet'));
  return { safetyBackupId: safety.id };
}

/**
 * Adds a zip with attached files. Everything in it is checked first. Files that are missing in storage are
 * added under their old names, where a restore finds them. The data itself stays as it is until then.
 */
export async function importArchive(ctx: AppContext, path: string): Promise<ImportedBackup> {
  const archive = await openArchive(path);
  try {
    const { file, problems } = validateBackup(archive.backup);
    if (!file) throw badRequest(problems[0] ?? 'Invalid backup', 'INVALID_BACKUP', { problems });
    const ownership = ownershipProblem(ctx.storage, file);
    if (ownership) throw badRequest(ownership, 'INVALID_BACKUP');
    const present = await storedFiles(ctx);
    const wanted = attachmentsOf(file.data).filter(
      (a) => archive.files.has(a.id) && !present.has(a.fileId) && !present.has(a.id),
    );
    await mapLimit(wanted, 4, async (a) => storeFile(ctx, a, await archive.read(a.id)));
    const known = (await stored(ctx)).find((b) => b.id === file.meta.id);
    const { id, kind, createdAt, sizeBytes } = known ?? (await importBackup(ctx, archive.backup));
    return { id, kind, createdAt, sizeBytes, filesAdded: wanted.length };
  } finally {
    archive.close();
  }
}

/** Adds a downloaded backup file to the list so it can be previewed and restored like any other. */
export async function importBackup(ctx: AppContext, content: Buffer): Promise<ImportedBackup> {
  const { file, problems } = validateBackup(content);
  if (!file) throw badRequest(problems[0] ?? 'Invalid backup', 'INVALID_BACKUP', { problems });
  const { id, kind, createdAt } = file.meta;
  if (!ID_PATTERN.test(id)) throw badRequest('The backup has an invalid name', 'INVALID_BACKUP');
  if ((await stored(ctx)).some((b) => b.id === id)) throw conflict('This backup is already in the list');
  const saved = await ctx.storage.saveFile(BACKUP_FOLDERS.manual, `${id}.json`, content, 'application/json');
  return { id, kind, createdAt, sizeBytes: saved.size, filesAdded: 0 };
}

/** Creates today's backup unless it exists already. */
export async function runDailyBackup(ctx: AppContext): Promise<boolean> {
  if (!getConfig(ctx.storage).dailyBackups) return false;
  const { timezone } = getWorkspace(ctx.storage);
  const today = todayIn(timezone, ctx.clock());
  const exists = (await stored(ctx)).some(
    (b) => b.kind === 'DAILY' && todayIn(timezone, new Date(b.createdAt)) === today,
  );
  if (exists) return false;
  await createBackup(ctx, 'DAILY', null);
  return true;
}
