import { createProjectSchema, updateProjectSchema } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { createProject, findProject, toProjectView, updateProject } from './projects.service';

export function projectsRouter(ctx: AppContext): Router {
  const router = Router();
  const write = requirePermission('projects.write');

  router.get('/', (_req, res) => {
    const projects = ctx.storage.all('projects').map((p) => toProjectView(ctx, p));
    res.json(projects.sort((a, b) => a.name.localeCompare(b.name)));
  });
  router.post('/', write, async (req, res) => {
    const project = await createProject(ctx, currentMember(req), parse(createProjectSchema, req.body));
    res.status(201).json(toProjectView(ctx, project));
  });
  router.get('/:id', (req, res) => {
    res.json(toProjectView(ctx, findProject(ctx.storage, param(req))));
  });
  router.put('/:id', write, async (req, res) => {
    const patch = parse(updateProjectSchema, req.body);
    res.json(toProjectView(ctx, await updateProject(ctx, currentMember(req), param(req), patch)));
  });
  /** Projects are archived, never erased, so issue history stays intact. */
  router.delete('/:id', write, async (req, res) => {
    const { id, version } = findProject(ctx.storage, param(req));
    const project = await updateProject(ctx, currentMember(req), id, { status: 'ARCHIVED', version });
    res.json(toProjectView(ctx, project));
  });
  return router;
}
