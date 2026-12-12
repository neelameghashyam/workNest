import {
  canEditWorklog,
  formatDuration,
  type MemberRecord,
  type Worklog,
  type WorklogView,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import type { Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';
import { badRequest, forbidden, notFound } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { requireOpenProject } from '../projects/projects.service';
import { workspaceToday } from '../settings/settings.service';
import { findIssue } from './issues.queries';

interface Input {
  minutes: number;
  date: string;
  note: string;
}

export interface WorklogFilter {
  from?: string | undefined;
  to?: string | undefined;
  memberId?: string | undefined;
  projectId?: string | undefined;
  issueId?: string | undefined;
}

export function filterWorklogs(ctx: AppContext, filter: WorklogFilter): Worklog[] {
  return ctx.storage
    .all('worklogs')
    .filter(
      (w) =>
        (!filter.from || w.date >= filter.from) &&
        (!filter.to || w.date <= filter.to) &&
        (!filter.memberId || w.memberId === filter.memberId) &&
        (!filter.projectId || w.projectId === filter.projectId) &&
        (!filter.issueId || w.issueId === filter.issueId),
    );
}

export function listWorklogs(ctx: AppContext, filter: WorklogFilter): WorklogView[] {
  return filterWorklogs(ctx, filter)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .map((w) => {
      const issue = ctx.storage.get('issues', w.issueId);
      return { ...w, issueKey: issue?.key ?? '', issueTitle: issue?.title ?? '' };
    });
}

function checkDate(ctx: AppContext, date: string) {
  if (date > workspaceToday(ctx.storage, ctx.clock()))
    throw badRequest('Time cannot be logged in the future', 'FUTURE_DATE');
}

export function addWorklog(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  input: Input,
): Promise<Worklog> {
  checkDate(ctx, input.date);
  return ctx.storage.transact('log work', (tx) => {
    const issue = findIssue(tx, idOrKey);
    requireOpenProject(tx, issue.projectId);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'WORKLOG_ADDED',
      summary: `logged ${formatDuration(input.minutes)} on ${issue.key}`,
      issue,
    });
    return tx.put('worklogs', {
      id: newId('wlg'),
      issueId: issue.id,
      projectId: issue.projectId,
      memberId: actor.id,
      ...input,
      createdAt: tx.now,
      updatedAt: tx.now,
    });
  });
}

function open(tx: Transaction, actor: MemberRecord, id: string) {
  const worklog = tx.get('worklogs', id);
  if (!worklog) throw notFound('Time entry');
  if (!canEditWorklog(actor, worklog)) throw forbidden('You can only change your own time entries');
  requireOpenProject(tx, worklog.projectId);
  return { worklog, issue: findIssue(tx, worklog.issueId) };
}

export function updateWorklog(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  input: Input,
): Promise<Worklog> {
  checkDate(ctx, input.date);
  return ctx.storage.transact('update time entry', (tx) => {
    const { worklog, issue } = open(tx, actor, id);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'WORKLOG_UPDATED',
      summary: `changed a time entry on ${issue.key}`,
      issue,
      changes: [
        { field: 'minutes', from: formatDuration(worklog.minutes), to: formatDuration(input.minutes) },
      ],
    });
    return tx.put('worklogs', { ...worklog, ...input, updatedAt: tx.now });
  });
}

export function deleteWorklog(ctx: AppContext, actor: MemberRecord, id: string): Promise<void> {
  return ctx.storage.transact('delete time entry', (tx) => {
    const { worklog, issue } = open(tx, actor, id);
    tx.delete('worklogs', id);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'WORKLOG_DELETED',
      summary: `removed ${formatDuration(worklog.minutes)} from ${issue.key}`,
      issue,
    });
  });
}
