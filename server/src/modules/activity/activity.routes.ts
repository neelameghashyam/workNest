import { activityQuerySchema } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { parse } from '../../lib/http';
import { listActivity } from './activity.service';

/** Read only: audit events are written by the operations they describe and cannot be changed. */
export function activityRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/', (req, res) => {
    res.json(listActivity(ctx.storage, parse(activityQuerySchema, req.query)));
  });
  return router;
}
