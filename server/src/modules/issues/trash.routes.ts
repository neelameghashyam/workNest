import { restoreManySchema } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { listTrash, purgeFromTrash, restoreFromTrash, restoreMany } from './trash.service';

export function trashRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(listTrash(ctx));
  });
  router.post('/restore', requirePermission('issues.write'), async (req, res) => {
    res.json(await restoreMany(ctx, currentMember(req), parse(restoreManySchema, req.body).ids));
  });
  router.post('/:id/restore', requirePermission('issues.write'), async (req, res) => {
    res.json(await restoreFromTrash(ctx, currentMember(req), param(req)));
  });
  router.delete('/:id', requirePermission('trash.purge'), async (req, res) => {
    await purgeFromTrash(ctx, currentMember(req), param(req));
    res.status(204).end();
  });
  return router;
}
