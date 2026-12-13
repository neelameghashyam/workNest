import { restoreBackupSchema } from '@worknest/shared';
import { Router } from 'express';
import multer from 'multer';
import type { AppContext } from '../../context';
import { badRequest } from '../../lib/errors';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { limiter } from '../../middleware/security';
import {
  createBackup,
  deleteBackup,
  importBackup,
  listBackups,
  previewRestore,
  readBackup,
  restoreBackup,
} from './backups.service';

export function backupsRouter(ctx: AppContext): Router {
  const router = Router();
  router.use(requirePermission('backups.manage'));
  const strict = limiter(ctx.env, { limit: 10 });
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024, files: 1 },
  });

  router.get('/', async (_req, res) => {
    res.json(await listBackups(ctx));
  });
  router.post('/', strict, async (req, res) => {
    res.status(201).json(await createBackup(ctx, 'MANUAL', currentMember(req)));
  });
  router.post('/import', strict, upload.single('file'), async (req, res) => {
    if (!req.file) throw badRequest('Choose a backup file', 'NO_FILE');
    res.status(201).json(await importBackup(ctx, req.file.buffer));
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
  return router;
}
