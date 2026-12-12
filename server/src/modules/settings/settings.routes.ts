import { updateConfigSchema, updateWorkspaceSchema } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { currentMember, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { getConfig, getWorkspace, updateConfig, updateWorkspace } from './settings.service';

export function settingsRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json({ workspace: getWorkspace(ctx.storage), config: getConfig(ctx.storage) });
  });
  router.patch('/workspace', requirePermission('workspace.manage'), async (req, res) => {
    res.json(await updateWorkspace(ctx, currentMember(req), parse(updateWorkspaceSchema, req.body)));
  });
  router.patch('/config', requirePermission('config.manage'), async (req, res) => {
    res.json(await updateConfig(ctx, currentMember(req), parse(updateConfigSchema, req.body)));
  });
  return router;
}
