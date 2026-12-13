import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TYPES,
  INLINE_IMAGE_TYPES,
  canDeleteAttachment,
  idSchema,
  type Attachment,
} from '@worknest/shared';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { ATTACHMENT_FILES } from '../../integrations/storage/layout';
import { newId } from '../../lib/crypto';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { limiter } from '../../middleware/security';
import { recordActivity } from '../activity/activity.service';
import { findIssue } from '../issues/issues.queries';
import { requireOpenProject } from '../projects/projects.service';

const targetSchema = z.object({ issueId: idSchema.optional(), projectId: idSchema.optional() });

const startsWith = (content: Buffer, ...bytes: number[]) => bytes.every((b, i) => content[i] === b);
const ascii = (content: Buffer, start: number, end: number) =>
  content.subarray(start, end).toString('latin1');
const isZip = (c: Buffer) => startsWith(c, 0x50, 0x4b);

/** File types are decided by extension and confirmed by content. The type claimed by the browser is ignored. */
const SIGNATURES: Record<string, (content: Buffer) => boolean> = {
  png: (c) => startsWith(c, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
  jpg: (c) => startsWith(c, 0xff, 0xd8, 0xff),
  jpeg: (c) => startsWith(c, 0xff, 0xd8, 0xff),
  gif: (c) => /^GIF8[79]a$/.test(ascii(c, 0, 6)),
  webp: (c) => ascii(c, 0, 4) === 'RIFF' && ascii(c, 8, 12) === 'WEBP',
  pdf: (c) => ascii(c, 0, 5) === '%PDF-',
  zip: isZip,
  docx: isZip,
  xlsx: isZip,
  pptx: isZip,
};

export function cleanFileName(original: string): string {
  // Browsers send UTF-8 names that multer decodes as latin1.
  const decoded = Buffer.from(original, 'latin1').toString('utf8');
  const name = (decoded.includes('�') ? original : decoded).split(/[\\/]/).pop() ?? '';
  const clean = name
    .replace(/[\p{Cc}<>:"|?*]/gu, '')
    .replace(/^\.+/, '')
    .trim();
  if (clean.length <= 120) return clean || 'file';
  const dot = clean.lastIndexOf('.');
  return clean.slice(0, 100) + (dot > 0 ? clean.slice(dot).slice(0, 12) : '');
}

export function attachmentsRouter(ctx: AppContext): Router {
  const router = Router();
  const write = requirePermission('attachments.write');
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: ATTACHMENT_MAX_BYTES, files: 1, fields: 5, fieldSize: 200 },
  });

  router.post('/', write, limiter(ctx.env, { limit: 40 }), upload.single('file'), async (req, res) => {
    const actor = currentMember(req);
    const { file } = req;
    if (!file?.size) throw badRequest('Choose a file to upload', 'NO_FILE');
    const target = parse(targetSchema, req.body);
    const fileName = cleanFileName(file.originalname);
    const extension = fileName.split('.').pop()!.toLowerCase();
    const mimeType = Object.hasOwn(ATTACHMENT_TYPES, extension) ? ATTACHMENT_TYPES[extension] : undefined;
    if (!mimeType) throw badRequest(`.${extension} files are not allowed`, 'FILE_TYPE_NOT_ALLOWED');
    if (SIGNATURES[extension]?.(file.buffer) === false)
      throw badRequest(`This file is not a valid .${extension}`, 'FILE_CONTENT_MISMATCH');

    const issue = target.issueId ? findIssue(ctx.storage, target.issueId) : null;
    const projectId = issue?.projectId ?? target.projectId ?? null;
    if (projectId) requireOpenProject(ctx.storage, projectId);

    const id = newId('att');
    const stored = await ctx.storage.saveFile(ATTACHMENT_FILES, `${id}.${extension}`, file.buffer, mimeType);
    try {
      const attachment = await ctx.storage.transact('add attachment', (tx) => {
        const record: Attachment = {
          id,
          fileId: stored.id,
          issueId: issue && findIssue(tx, issue.id).id,
          projectId,
          fileName,
          mimeType,
          size: file.size,
          uploadedBy: actor.id,
          createdAt: tx.now,
        };
        if (issue)
          recordActivity(tx, {
            actorId: actor.id,
            type: 'ATTACHMENT_ADDED',
            summary: `attached ${fileName} to ${issue.key}`,
            issue,
          });
        return tx.put('attachments', record);
      });
      res.status(201).json(attachment);
    } catch (error) {
      // A deferred write still completes later and will need the file.
      if ((error as { code?: string }).code !== 'WRITE_DEFERRED') await ctx.storage.removeFile(stored.id);
      throw error;
    }
  });

  router.get('/:id/content', async (req, res) => {
    const attachment = ctx.storage.get('attachments', param(req));
    if (!attachment) throw notFound('Attachment');
    const content = await ctx.storage.readFile(attachment.fileId);
    const inline = INLINE_IMAGE_TYPES.includes(attachment.mimeType) && req.query.download === undefined;
    res.set({
      'Content-Type': attachment.mimeType,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      // Files never change once uploaded, but they stay private to this browser.
      'Cache-Control': 'private, max-age=86400, immutable',
    });
    res.send(content);
  });

  router.delete('/:id', write, async (req, res) => {
    const actor = currentMember(req);
    const fileId = await ctx.storage.transact('delete attachment', (tx) => {
      const attachment = tx.get('attachments', param(req));
      if (!attachment) throw notFound('Attachment');
      if (!canDeleteAttachment(actor, attachment)) throw forbidden('You can only delete files you uploaded');
      if (attachment.projectId) requireOpenProject(tx, attachment.projectId);
      const issue = tx.get('issues', attachment.issueId);
      tx.delete('attachments', attachment.id);
      if (issue)
        recordActivity(tx, {
          actorId: actor.id,
          type: 'ATTACHMENT_DELETED',
          summary: `removed ${attachment.fileName} from ${issue.key}`,
          issue,
        });
      return attachment.fileId;
    });
    await ctx.storage.removeFile(fileId);
    res.status(204).end();
  });

  return router;
}
