import {
  completeSprintSchema,
  createSprintSchema,
  idSchema,
  planIssuesSchema,
  startSprintSchema,
  updateSprintSchema,
} from '@worknest/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { toIssueSummary } from '../issues/issues.queries';
import {
  burndownReport,
  completeSprint,
  createSprint,
  deleteSprint,
  findSprint,
  listSprints,
  planIssues,
  startSprint,
  toSprintView,
  updateSprint,
} from './sprints.service';

const querySchema = z.object({ projectId: idSchema.optional() });

export function sprintsRouter(ctx: AppContext): Router {
  const router = Router();
  const write = requirePermission('issues.write');

  router.get('/', (req, res) => {
    res.json(listSprints(ctx, parse(querySchema, req.query).projectId));
  });
  router.post('/', write, async (req, res) => {
    const sprint = await createSprint(ctx, currentMember(req), parse(createSprintSchema, req.body));
    res.status(201).json(toSprintView(ctx.storage, sprint));
  });
  router.post('/plan', write, async (req, res) => {
    const { issueIds, sprintId } = parse(planIssuesSchema, req.body);
    const issues = await planIssues(ctx, currentMember(req), issueIds, sprintId);
    res.json(issues.map((issue) => toIssueSummary(ctx, issue)));
  });
  router.get('/:id', (req, res) => {
    res.json(toSprintView(ctx.storage, findSprint(ctx.storage, param(req))));
  });
  router.get('/:id/burndown', (req, res) => {
    res.json(burndownReport(ctx, param(req)));
  });
  router.put('/:id', write, async (req, res) => {
    const patch = parse(updateSprintSchema, req.body);
    res.json(toSprintView(ctx.storage, await updateSprint(ctx, currentMember(req), param(req), patch)));
  });
  router.patch('/:id/start', write, async (req, res) => {
    const dates = parse(startSprintSchema, req.body);
    res.json(toSprintView(ctx.storage, await startSprint(ctx, currentMember(req), param(req), dates)));
  });
  router.patch('/:id/complete', write, async (req, res) => {
    const { moveUnfinishedTo } = parse(completeSprintSchema, req.body);
    const sprint = await completeSprint(ctx, currentMember(req), param(req), moveUnfinishedTo);
    res.json(toSprintView(ctx.storage, sprint));
  });
  router.delete('/:id', write, async (req, res) => {
    await deleteSprint(ctx, currentMember(req), param(req));
    res.status(204).end();
  });
  return router;
}
