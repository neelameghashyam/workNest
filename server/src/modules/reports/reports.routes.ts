import {
  CSV_REPORTS,
  addDays,
  dateSchema,
  daysBetween,
  idSchema,
  rangeQuerySchema,
  searchQuerySchema,
} from '@worknest/shared';
import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest } from '../../lib/errors';
import { currentMember, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { csvReport } from './csv';
import { calendar, personalDashboard, reports, teamDashboard, timeReport } from './reports.service';
import { search } from './search.service';

const calendarSchema = z.object({ from: dateSchema, to: dateSchema, projectId: idSchema.optional() });
const csvSchema = rangeQuerySchema.extend({ report: z.enum(CSV_REPORTS) });

function checkRange<T extends { from?: string | undefined; to?: string | undefined }>(query: T): T {
  if (query.from && query.to && (query.from > query.to || daysBetween(query.from, query.to) > 366))
    throw badRequest('Choose a range of at most one year', 'INVALID_RANGE');
  return query;
}

export function dashboardRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/personal', (req, res) => {
    res.json(personalDashboard(ctx, currentMember(req).id));
  });
  router.get('/team', (_req, res) => {
    res.json(teamDashboard(ctx));
  });
  return router;
}

export function reportsRouter(ctx: AppContext): Router {
  const router = Router();
  router.use(requirePermission('reports.view'));
  router.get('/', (req, res) => {
    res.json(reports(ctx, checkRange(parse(rangeQuerySchema, req.query))));
  });
  router.get('/time', (req, res) => {
    res.json(timeReport(ctx, checkRange(parse(rangeQuerySchema, req.query))));
  });
  router.get('/export.csv', (req, res) => {
    const { report, ...query } = checkRange(parse(csvSchema, req.query));
    const csv = csvReport(ctx, report, query);
    res.attachment(`worknest-${report}-${ctx.clock().toISOString().slice(0, 10)}.csv`);
    res.type('text/csv').send(csv);
  });
  return router;
}

export function calendarRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/', (req, res) => {
    const range = parse(calendarSchema, req.query);
    if (range.to > addDays(range.from, 62)) throw badRequest('Choose a range of at most two months');
    res.json(calendar(ctx, checkRange(range)));
  });
  return router;
}

export function searchRouter(ctx: AppContext): Router {
  const router = Router();
  router.get('/', (req, res) => {
    res.json(search(ctx, parse(searchQuerySchema, req.query).q));
  });
  return router;
}
