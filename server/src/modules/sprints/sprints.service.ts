import {
  canManageSprints,
  canTransition,
  shortDate,
  type BurndownReport,
  type FieldChange,
  type Issue,
  type MemberRecord,
  type Sprint,
  type SprintView,
  type VelocityPoint,
  type createSprintSchema,
  type planIssuesSchema,
  type updateSprintSchema,
} from '@worknest/shared';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import type { ReadStore, Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';
import { badRequest, conflict, forbidden, notFound, versionConflict } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { findIssue } from '../issues/issues.queries';
import { applyIssueChange, placeBetween } from '../issues/issues.service';
import { notify } from '../notifications/notifications.service';
import { requireOpenProject } from '../projects/projects.service';
import { getConfig, getWorkspace } from '../settings/settings.service';
import { burndown } from './burndown';

export function findSprint(store: ReadStore, id: string): Sprint {
  const sprint = store.get('sprints', id);
  if (!sprint) throw notFound('Sprint');
  return sprint;
}

/** Loads the sprint for a change, after checking the actor may manage sprints. */
function open(tx: Transaction, actor: MemberRecord, id: string): Sprint {
  if (!canManageSprints(actor, getConfig(tx))) throw forbidden('Only the owner manages sprints here');
  const sprint = findSprint(tx, id);
  requireOpenProject(tx, sprint.projectId);
  return sprint;
}

const sprintIssues = (store: ReadStore, sprintId: string) =>
  store.all('issues').filter((i) => i.sprintId === sprintId);
const points = (issues: Issue[]) => issues.reduce((sum, i) => sum + (i.storyPoints ?? 0), 0);

export function toSprintView(store: ReadStore, sprint: Sprint): SprintView {
  // Carried-over issues have left a completed sprint, so its totals come from the frozen result.
  if (sprint.result) {
    const { result } = sprint;
    return {
      ...sprint,
      totals: {
        issues: result.completedIssueIds.length + result.carriedOverIssueIds.length,
        done: result.completedIssues,
        points: result.burndownPoints.at(-1)?.scope ?? result.committedPoints,
        donePoints: result.completedPoints,
        estimateMinutes: 0,
      },
    };
  }
  const issues = sprintIssues(store, sprint.id);
  const done = issues.filter((i) => i.status === 'DONE');
  return {
    ...sprint,
    totals: {
      issues: issues.length,
      done: done.length,
      points: points(issues),
      donePoints: points(done),
      estimateMinutes: issues.reduce((sum, i) => sum + (i.estimateMinutes ?? 0), 0),
    },
  };
}

const STATUS_ORDER = { ACTIVE: 0, PLANNED: 1, COMPLETED: 2 };
export function listSprints(ctx: AppContext, projectId?: string): SprintView[] {
  return ctx.storage
    .all('sprints')
    .filter((s) => !projectId || s.projectId === projectId)
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
        (a.status === 'COMPLETED'
          ? b.completedAt!.localeCompare(a.completedAt!)
          : (a.startDate ?? '9999').localeCompare(b.startDate ?? '9999') ||
            a.createdAt.localeCompare(b.createdAt)),
    )
    .map((s) => toSprintView(ctx.storage, s));
}

export function createSprint(
  ctx: AppContext,
  actor: MemberRecord,
  input: z.output<typeof createSprintSchema>,
): Promise<Sprint> {
  return ctx.storage.transact('create sprint', (tx) => {
    if (!canManageSprints(actor, getConfig(tx))) throw forbidden('Only the owner manages sprints here');
    const project = requireOpenProject(tx, input.projectId);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'SPRINT_CREATED',
      summary: `created ${input.name}`,
      projectId: project.id,
    });
    return tx.put('sprints', {
      id: newId('spr'),
      projectId: project.id,
      name: input.name,
      goal: input.goal ?? null,
      status: 'PLANNED',
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      startedAt: null,
      completedAt: null,
      committedIssueIds: [],
      scopeLog: [],
      result: null,
      createdBy: actor.id,
      createdAt: tx.now,
      updatedAt: tx.now,
      version: 1,
    });
  });
}

export function updateSprint(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  { version, ...patch }: z.output<typeof updateSprintSchema>,
): Promise<Sprint> {
  return ctx.storage.transact('update sprint', (tx) => {
    const current = open(tx, actor, id);
    if (current.version !== version) throw versionConflict(current.name);
    if (current.status === 'COMPLETED')
      throw conflict('A completed sprint cannot be edited', 'SPRINT_COMPLETED');
    const next: Sprint = {
      ...current,
      name: patch.name ?? current.name,
      goal: patch.goal === undefined ? current.goal : patch.goal,
      startDate: patch.startDate === undefined ? current.startDate : patch.startDate,
      endDate: patch.endDate === undefined ? current.endDate : patch.endDate,
    };
    if (next.startDate && next.endDate && next.startDate > next.endDate)
      throw badRequest('End date must be on or after the start date');
    if (next.status === 'ACTIVE' && (!next.startDate || !next.endDate))
      throw badRequest('An active sprint needs both dates');
    const changes: FieldChange[] = (['name', 'startDate', 'endDate'] as const)
      .filter((k) => next[k] !== current[k])
      .map((k) => ({ field: k, from: current[k], to: next[k] }));
    if (JSON.stringify(next.goal) !== JSON.stringify(current.goal))
      changes.push({ field: 'goal', from: null, to: null });
    if (!changes.length) return current;
    recordActivity(tx, {
      actorId: actor.id,
      type: 'SPRINT_UPDATED',
      summary: `updated ${next.name}`,
      projectId: next.projectId,
      changes,
    });
    return tx.put('sprints', { ...next, version: current.version + 1, updatedAt: tx.now });
  });
}

const everyone = (tx: Transaction) => tx.all('members').map((m) => m.id);

export function startSprint(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  dates: { startDate: string; endDate: string },
): Promise<Sprint> {
  return ctx.storage.transact('start sprint', (tx) => {
    const sprint = open(tx, actor, id);
    if (sprint.status !== 'PLANNED')
      throw conflict('Only a planned sprint can be started', 'SPRINT_NOT_PLANNED');
    const running = tx.all('sprints').find((s) => s.projectId === sprint.projectId && s.status === 'ACTIVE');
    if (running) throw conflict(`${running.name} is still active. Complete it first.`, 'SPRINT_ACTIVE');
    const issues = sprintIssues(tx, id);
    if (!issues.length) throw badRequest('Add at least one issue before starting the sprint', 'SPRINT_EMPTY');
    recordActivity(tx, {
      actorId: actor.id,
      type: 'SPRINT_STARTED',
      summary: `started ${sprint.name}`,
      projectId: sprint.projectId,
    });
    notify(tx, everyone(tx), {
      type: 'SPRINT_STARTED',
      title: `${sprint.name} started`,
      detail: `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}, ends ${shortDate(dates.endDate)}`,
      link: `/sprints/${sprint.id}`,
      actorId: actor.id,
    });
    return tx.put('sprints', {
      ...sprint,
      ...dates,
      status: 'ACTIVE',
      startedAt: tx.now,
      committedIssueIds: issues.map((i) => i.id),
      scopeLog: [],
      version: sprint.version + 1,
      updatedAt: tx.now,
    });
  });
}

/** Freezes the results and moves unfinished issues to another sprint or the backlog. */
export function completeSprint(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  moveUnfinishedTo: string | null,
): Promise<Sprint> {
  return ctx.storage.transact('complete sprint', (tx) => {
    const sprint = open(tx, actor, id);
    if (sprint.status !== 'ACTIVE')
      throw conflict('Only an active sprint can be completed', 'SPRINT_NOT_ACTIVE');
    const target = moveUnfinishedTo ? findSprint(tx, moveUnfinishedTo) : null;
    if (target && (target.projectId !== sprint.projectId || target.status !== 'PLANNED'))
      throw badRequest('Unfinished issues can only move to a planned sprint of the same project');

    const issues = sprintIssues(tx, id);
    const done = issues.filter((i) => i.status === 'DONE');
    const unfinished = issues.filter((i) => i.status !== 'DONE');
    const byId = new Map(tx.all('issues').map((i) => [i.id, i]));
    const committed = sprint.committedIssueIds.flatMap((i) => byId.get(i) ?? []);
    const ended: Sprint = { ...sprint, completedAt: tx.now };
    const chart = { timezone: getWorkspace(tx).timezone, now: new Date(tx.now) };

    for (const issue of unfinished)
      tx.put('issues', {
        ...issue,
        sprintId: target?.id ?? null,
        version: issue.version + 1,
        updatedAt: tx.now,
      });
    recordActivity(tx, {
      actorId: actor.id,
      type: 'SPRINT_COMPLETED',
      summary: `completed ${sprint.name}: ${done.length} done, ${unfinished.length} carried over`,
      projectId: sprint.projectId,
    });
    notify(tx, everyone(tx), {
      type: 'SPRINT_COMPLETED',
      title: `${sprint.name} completed`,
      detail: `${done.length} done, ${unfinished.length} moved to ${target?.name ?? 'the backlog'}`,
      link: `/sprints/${sprint.id}`,
      actorId: actor.id,
    });
    return tx.put('sprints', {
      ...ended,
      status: 'COMPLETED',
      result: {
        committedPoints: points(committed),
        completedPoints: points(done),
        committedIssues: sprint.committedIssueIds.length,
        completedIssues: done.length,
        completedIssueIds: done.map((i) => i.id),
        carriedOverIssueIds: unfinished.map((i) => i.id),
        carriedOverTo: target?.id ?? null,
        burndownPoints: burndown(ended, byId, { ...chart, measure: 'points' }),
        burndownIssues: burndown(ended, byId, { ...chart, measure: 'issues' }),
      },
      version: sprint.version + 1,
      updatedAt: tx.now,
    });
  });
}

export function deleteSprint(ctx: AppContext, actor: MemberRecord, id: string): Promise<void> {
  return ctx.storage.transact('delete sprint', (tx) => {
    const sprint = open(tx, actor, id);
    if (sprint.status !== 'PLANNED')
      throw conflict('Only a planned sprint can be deleted', 'SPRINT_NOT_PLANNED');
    for (const issue of sprintIssues(tx, id))
      tx.put('issues', { ...issue, sprintId: null, version: issue.version + 1, updatedAt: tx.now });
    tx.delete('sprints', id);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'SPRINT_DELETED',
      summary: `deleted ${sprint.name}`,
      projectId: sprint.projectId,
    });
  });
}

/**
 * The change that puts an issue into a sprint or back to the backlog. Planned work becomes "to do", and
 * work that was not started returns to the backlog status, unless the workflow forbids it.
 */
export function planningPatch(store: ReadStore, issue: Issue, sprintId: string | null) {
  const [from, to] = sprintId ? (['BACKLOG', 'TO_DO'] as const) : (['TO_DO', 'BACKLOG'] as const);
  const follows = issue.sprintId !== sprintId && issue.status === from;
  return follows && canTransition(getConfig(store), from, to) ? { sprintId, status: to } : { sprintId };
}

/** Moves several issues into a sprint or back to the backlog in one step, optionally to a certain place. */
export function planIssues(
  ctx: AppContext,
  actor: MemberRecord,
  { issueIds, sprintId, beforeId, afterId }: z.output<typeof planIssuesSchema>,
): Promise<Issue[]> {
  return ctx.storage.transact('plan issues', (tx) => {
    let above = beforeId;
    return [...new Set(issueIds)].map((id) => {
      const issue = findIssue(tx, id);
      const planned = applyIssueChange(tx, actor, issue, planningPatch(tx, issue, sprintId));
      const placed = placeBetween(tx, planned, above, afterId);
      // Several issues stay together, in the order they were given.
      if (above || afterId) above = placed.id;
      return placed;
    });
  });
}

export function burndownReport(ctx: AppContext, id: string): BurndownReport {
  const { storage } = ctx;
  const sprint = findSprint(storage, id);
  if (sprint.result)
    return { sprintId: id, points: sprint.result.burndownPoints, issues: sprint.result.burndownIssues };
  const issues = new Map(storage.all('issues').map((i) => [i.id, i]));
  const options = { timezone: getWorkspace(storage).timezone, now: ctx.clock() };
  return {
    sprintId: id,
    points: burndown(sprint, issues, { ...options, measure: 'points' }),
    issues: burndown(sprint, issues, { ...options, measure: 'issues' }),
  };
}

/** The most recent completed sprints, oldest first. */
export function velocity(ctx: AppContext, projectId?: string, limit = 8): VelocityPoint[] {
  return ctx.storage
    .all('sprints')
    .filter((s) => s.result && s.completedAt && (!projectId || s.projectId === projectId))
    .sort((a, b) => a.completedAt!.localeCompare(b.completedAt!))
    .slice(-limit)
    .map((s) => ({
      sprintId: s.id,
      name: s.name,
      completedAt: s.completedAt!,
      committedPoints: s.result!.committedPoints,
      completedPoints: s.result!.completedPoints,
      committedIssues: s.result!.committedIssues,
      completedIssues: s.result!.completedIssues,
    }));
}
