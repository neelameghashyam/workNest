import {
  assignIssueSchema,
  bulkIdsSchema,
  bulkUpdateSchema,
  createCommentSchema,
  createIssueSchema,
  createLinkSchema,
  issueQuerySchema,
  moveIssueSchema,
  rangeQuerySchema,
  updateCommentSchema,
  updateIssueSchema,
  worklogInputSchema,
} from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { listActivity } from '../activity/activity.service';
import { bulkDelete, bulkUpdate } from './bulk.service';
import { addComment, deleteComment, editComment, listComments } from './comments.service';
import { findIssue, listIssues, toIssueDetail } from './issues.queries';
import { createIssue, linkIssues, moveIssue, unlinkIssues, updateIssue } from './issues.service';
import { trashIssue } from './trash.service';
import { addWorklog, deleteWorklog, listWorklogs, updateWorklog } from './worklogs.service';

export function issuesRouter(ctx: AppContext): Router {
  const router = Router();
  const write = requirePermission('issues.write');

  router.get('/', (req, res) => {
    res.json(listIssues(ctx, parse(issueQuerySchema, req.query)));
  });
  router.post('/', write, async (req, res) => {
    const issue = await createIssue(ctx, currentMember(req), parse(createIssueSchema, req.body));
    res.status(201).json(toIssueDetail(ctx, issue));
  });
  router.post('/bulk', write, async (req, res) => {
    const { issueIds, change } = parse(bulkUpdateSchema, req.body);
    res.json(await bulkUpdate(ctx, currentMember(req), issueIds, change));
  });
  router.post('/bulk-delete', write, async (req, res) => {
    res.json(await bulkDelete(ctx, currentMember(req), parse(bulkIdsSchema, req.body).issueIds));
  });
  router.get('/:id', (req, res) => {
    res.json(toIssueDetail(ctx, findIssue(ctx.storage, param(req))));
  });
  router.put('/:id', write, async (req, res) => {
    const patch = parse(updateIssueSchema, req.body);
    res.json(toIssueDetail(ctx, await updateIssue(ctx, currentMember(req), param(req), patch)));
  });
  router.delete('/:id', write, async (req, res) => {
    res.json(await trashIssue(ctx, currentMember(req), param(req)));
  });
  router.patch('/:id/status', write, async (req, res) => {
    const move = parse(moveIssueSchema, req.body);
    res.json(toIssueDetail(ctx, await moveIssue(ctx, currentMember(req), param(req), move)));
  });
  router.patch('/:id/assignee', write, async (req, res) => {
    const patch = parse(assignIssueSchema, req.body);
    res.json(toIssueDetail(ctx, await updateIssue(ctx, currentMember(req), param(req), patch)));
  });

  router.post('/:id/links', write, async (req, res) => {
    const link = parse(createLinkSchema, req.body);
    res.status(201).json(toIssueDetail(ctx, await linkIssues(ctx, currentMember(req), param(req), link)));
  });
  router.delete('/:id/links/:linkId', write, async (req, res) => {
    const issue = await unlinkIssues(ctx, currentMember(req), param(req), param(req, 'linkId'));
    res.json(toIssueDetail(ctx, issue));
  });

  router.get('/:id/comments', (req, res) => {
    res.json(listComments(ctx, param(req)));
  });
  router.post('/:id/comments', requirePermission('comments.write'), async (req, res) => {
    const { body } = parse(createCommentSchema, req.body);
    res.status(201).json(await addComment(ctx, currentMember(req), param(req), body));
  });

  router.get('/:id/activity', (req, res) => {
    res.json(listActivity(ctx.storage, { issueId: findIssue(ctx.storage, param(req)).id, limit: 200 }));
  });

  router.get('/:id/worklogs', (req, res) => {
    res.json(listWorklogs(ctx, { issueId: findIssue(ctx.storage, param(req)).id }));
  });
  router.post('/:id/worklogs', requirePermission('worklogs.write'), async (req, res) => {
    const input = parse(worklogInputSchema, req.body);
    res.status(201).json(await addWorklog(ctx, currentMember(req), param(req), input));
  });
  return router;
}

export function commentsRouter(ctx: AppContext): Router {
  const router = Router();
  router.use(requirePermission('comments.write'));
  router.put('/:id', async (req, res) => {
    res.json(await editComment(ctx, currentMember(req), param(req), parse(updateCommentSchema, req.body)));
  });
  router.delete('/:id', async (req, res) => {
    await deleteComment(ctx, currentMember(req), param(req));
    res.status(204).end();
  });
  return router;
}

export function worklogsRouter(ctx: AppContext): Router {
  const router = Router();
  const write = requirePermission('worklogs.write');
  router.get('/', (req, res) => {
    res.json(listWorklogs(ctx, parse(rangeQuerySchema, req.query)));
  });
  router.put('/:id', write, async (req, res) => {
    res.json(await updateWorklog(ctx, currentMember(req), param(req), parse(worklogInputSchema, req.body)));
  });
  router.delete('/:id', write, async (req, res) => {
    await deleteWorklog(ctx, currentMember(req), param(req));
    res.status(204).end();
  });
  return router;
}
