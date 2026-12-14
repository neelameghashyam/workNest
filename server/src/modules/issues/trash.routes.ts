import { Router } from 'express';
import type { AppContext } from '../../context';
import { currentMember, param } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { listTrash, purgeFromTrash, restoreFromTrash } from './trash.service';

export function trashRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(listTrash(ctx));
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
