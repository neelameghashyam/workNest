import fs from 'node:fs/promises';
import os from 'node:os';
import { pipeline } from 'node:stream/promises';
import { resetWorkspaceSchema, restoreBackupSchema, type ResetResult } from '@worknest/shared';
import { Router } from 'express';
import multer from 'multer';
import type { AppContext } from '../../context';
import { AppError, badRequest } from '../../lib/errors';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { limiter } from '../../middleware/security';
import { setPendingIdentity } from '../auth/auth.routes';
import { clearCookie } from '../auth/session';
import { MAX_BACKUP_BYTES } from './archive';
import {
  createBackup,
  deleteBackup,
  exportArchive,
  importArchive,
  importBackup,
  listBackups,
  previewRestore,
  readBackup,
  restoreBackup,
  secondCopyStatus,
  updateSecondCopy,
} from './backups.service';
import { resetWorkspace } from './reset.service';

export function backupsRouter(ctx: AppContext): Router {
  const router = Router();
  router.use(requirePermission('backups.manage'));
  const strict = limiter(ctx.env, { limit: 10 });
  const upload = multer({
    // Archives with attached files can be large, so they wait on the disk instead of in memory.
    storage: multer.diskStorage({ destination: os.tmpdir() }),
    limits: { fileSize: 4 * 1024 * 1024 * 1024, files: 1 },
  });

  router.get('/', async (_req, res) => {
    res.json(await listBackups(ctx));
  });
  router.post('/', strict, async (req, res) => {
    res.status(201).json(await createBackup(ctx, 'MANUAL', currentMember(req)));
  });
  router.post('/import', strict, upload.single('file'), async (req, res) => {
    if (!req.file) throw badRequest('Choose a backup file', 'NO_FILE');
    const { path, size } = req.file;
    try {
      if (await isZip(path)) return void res.status(201).json(await importArchive(ctx, path));
      if (size > MAX_BACKUP_BYTES) throw new AppError(413, 'FILE_TOO_LARGE', 'This file is too large');
      res.status(201).json(await importBackup(ctx, await fs.readFile(path)));
    } finally {
      await fs.rm(path, { force: true });
    }
  });
  router.get('/copy', async (_req, res) => {
    res.json(await secondCopyStatus(ctx));
  });
  router.post('/copy', strict, async (_req, res) => {
    await updateSecondCopy(ctx);
    res.json(await secondCopyStatus(ctx));
  });
  router.get('/:id/archive', async (req, res) => {
    const id = param(req);
    const archive = await exportArchive(ctx, id);
    res.attachment(`worknest-${id}.zip`).type('application/zip');
    // A failure halfway cuts the connection, so the browser reports a failed download.
    await pipeline(archive, res).catch((err: unknown) => ctx.logger.warn({ err }, 'download not completed'));
  });
  router.get('/:id/download', async (req, res) => {
    const id = param(req);
    const content = await readBackup(ctx, id);
    res.attachment(`worknest-${id}.json`).type('application/json').send(content);
  });
  router.get('/:id/preview', async (req, res) => {
    res.json(await previewRestore(ctx, param(req)));
  });
  router.post('/:id/restore', strict, async (req, res) => {
    const input = parse(restoreBackupSchema, req.body);
    res.json(await restoreBackup(ctx, currentMember(req), param(req), input));
  });
  router.delete('/:id', async (req, res) => {
    await deleteBackup(ctx, param(req));
    res.status(204).end();
  });
  return router;
}

async function isZip(path: string): Promise<boolean> {
  const file = await fs.open(path);
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(2), 0, 2, 0);
    return bytesRead === 2 && buffer.toString('latin1') === 'PK';
  } finally {
    await file.close();
  }
}

export function storageRouter(ctx: AppContext): Router {
  const router = Router();
  router.use(requirePermission('storage.manage'));
  router.get('/status', async (_req, res) => {
    res.json(await ctx.storage.status());
  });
  router.post('/recover', async (_req, res) => {
    await ctx.storage.recover();
    res.json(await ctx.storage.status());
  });
  router.post('/rebuild-indexes', limiter(ctx.env, { limit: 5 }), async (_req, res) => {
    const { records } = await ctx.storage.rebuildIndexes();
    await ctx.storage.logRecovery('INDEX_REBUILT', `Read ${records} records from their files`);
    res.json(await ctx.storage.status());
  });
  router.post('/reset', limiter(ctx.env, { limit: 5 }), async (req, res) => {
    const owner = currentMember(req);
    const complete = await resetWorkspace(ctx, owner, parse(resetWorkspaceSchema, req.body).confirm);
    clearCookie(ctx.env, res, 'session');
    // The owner has just proved who they are, so they can go straight on to the setup page.
    const { googleSub: sub, email, name, avatarUrl } = owner;
    setPendingIdentity(ctx, res, { sub, email, name, avatarUrl });
    const result: ResetResult = { complete, setupCode: ctx.setupCode };
    res.json(result);
  });
  return router;
}
