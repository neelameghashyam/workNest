import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { ATTACHMENT_MAX_BYTES, type Attachment } from '@worknest/shared';
import { open, type Entry, type ZipFile as ZipReader } from 'yauzl';
import { ZipFile } from 'yazl';
import { z } from 'zod';
import { badRequest } from '../../lib/errors';

/** One zip with a backup and the files attached to its issues. Entries are read and written one at a time. */
const FORMAT = 'worknest-archive';
const BACKUP_ENTRY = 'backup.json';
const MANIFEST_ENTRY = 'manifest.json';
const entryFor = (attachmentId: string) => `files/${attachmentId}`;
export const MAX_BACKUP_BYTES = 100 * 1024 * 1024;

const manifestSchema = z.object({
  format: z.literal(FORMAT),
  files: z.array(z.object({ id: z.string(), size: z.int().min(0), sha256: z.string() })),
  /** Attachments whose file was gone already when the archive was made. */
  missing: z.array(z.string()),
});
type Manifest = z.infer<typeof manifestSchema>;

/** `read` is called for one file after the other, and only when the receiver has taken the previous one. */
export function writeArchive(
  backup: Buffer,
  attachments: readonly Attachment[],
  missing: readonly string[],
  read: (attachment: Attachment) => Promise<Buffer>,
): NodeJS.ReadableStream {
  const zip = new ZipFile();
  const output = zip.outputStream as Readable;
  const manifest: Manifest = { format: FORMAT, files: [], missing: [...missing] };
  // A broken archive must not look like a finished download, so a failure ends the stream with an error.
  zip.on('error', (error: unknown) => output.destroy(error as Error));
  zip.addBuffer(backup, BACKUP_ENTRY);
  for (const attachment of attachments)
    zip.addReadStreamLazy(entryFor(attachment.id), { compress: false }, (done) => {
      read(attachment).then(
        (content) => {
          const sha256 = createHash('sha256').update(content).digest('hex');
          manifest.files.push({ id: attachment.id, size: content.length, sha256 });
          done(null, Readable.from([content], { objectMode: false }));
        },
        (error: unknown) => done(error as Error, undefined as never),
      );
    });
  // Comes last, because the checksums are only known once the files were read.
  zip.addReadStreamLazy(MANIFEST_ENTRY, (done) =>
    done(null, Readable.from([Buffer.from(JSON.stringify(manifest))], { objectMode: false })),
  );
  zip.end();
  return output;
}

const damaged = (detail: string) =>
  badRequest(`The archive cannot be used. ${detail}`, 'INVALID_BACKUP', { problems: [detail] });

export interface Archive {
  backup: Buffer;
  /** Attachment ids whose files are inside and complete. */
  files: Set<string>;
  read(attachmentId: string): Promise<Buffer>;
  close(): void;
}

/** Opens an archive and checks every file in it before anything is used. */
export async function openArchive(path: string): Promise<Archive> {
  const zip = await new Promise<ZipReader>((resolve, reject) =>
    open(path, { lazyEntries: true, autoClose: false }, (error, reader) =>
      error ? reject(damaged('It is not a complete zip file.')) : resolve(reader),
    ),
  );
  try {
    const entries = await listEntries(zip);
    const read = async (name: string, limit: number) => {
      const entry = entries.get(name);
      if (!entry) throw damaged(`"${name}" is missing.`);
      if (entry.uncompressedSize > limit) throw damaged(`"${name}" is too large.`);
      return readEntry(zip, entry);
    };
    const backup = await read(BACKUP_ENTRY, MAX_BACKUP_BYTES);
    let manifest: Manifest;
    try {
      const content = (await read(MANIFEST_ENTRY, 10 * 1024 * 1024)).toString('utf8');
      manifest = manifestSchema.parse(JSON.parse(content));
    } catch {
      throw damaged('Its list of files cannot be read.');
    }
    for (const file of manifest.files) {
      const content = await read(entryFor(file.id), ATTACHMENT_MAX_BYTES);
      const sum = createHash('sha256').update(content).digest('hex');
      if (content.length !== file.size || sum !== file.sha256)
        throw damaged('An attached file does not match its checksum.');
    }
    return {
      backup,
      files: new Set(manifest.files.map((f) => f.id)),
      read: (id) => read(entryFor(id), ATTACHMENT_MAX_BYTES),
      close: () => zip.close(),
    };
  } catch (error) {
    zip.close();
    throw error;
  }
}

function listEntries(zip: ZipReader): Promise<Map<string, Entry>> {
  return new Promise((resolve, reject) => {
    const entries = new Map<string, Entry>();
    zip.on('entry', (entry: Entry) => {
      entries.set(entry.fileName, entry);
      zip.readEntry();
    });
    zip.on('end', () => resolve(entries));
    zip.on('error', () => reject(damaged('It is damaged.')));
    zip.readEntry();
  });
}

function readEntry(zip: ZipReader, entry: Entry): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const fail = () => reject(damaged(`"${entry.fileName}" is damaged.`));
    zip.openReadStream(entry, (error, stream) => {
      if (error) return fail();
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => resolve(Buffer.concat(chunks)));
      stream.on('error', fail);
    });
  });
}
