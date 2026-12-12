import {
  ACTIVE_STATUSES,
  PROJECT_STATUS_LABELS,
  canArchiveProject,
  isOverdue,
  type FieldChange,
  type MemberRecord,
  type Project,
  type ProjectView,
  type createProjectSchema,
  type updateProjectSchema,
} from '@worknest/shared';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import type { ReadStore } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';
import { badRequest, conflict, forbidden, notFound, versionConflict } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { workspaceToday } from '../settings/settings.service';

/** Finds a project by id or by key. */
export function findProject(store: ReadStore, idOrKey: string): Project {
  const project =
    store.get('projects', idOrKey) ?? store.all('projects').find((p) => p.key === idOrKey.toUpperCase());
  if (!project) throw notFound('Project');
  return project;
}

export function requireOpenProject(store: ReadStore, idOrKey: string): Project {
  const project = findProject(store, idOrKey);
  if (project.status === 'ARCHIVED')
    throw conflict(`${project.name} is archived. Restore it to make changes.`, 'PROJECT_ARCHIVED');
  return project;
}

export function requireActiveMember(store: ReadStore, id: string): MemberRecord {
  const member = store.get('members', id);
  if (member?.status !== 'ACTIVE') throw badRequest('That person is not an active member', 'INACTIVE_MEMBER');
  return member;
}

export function toProjectView(ctx: AppContext, project: Project): ProjectView {
  const today = workspaceToday(ctx.storage, ctx.clock());
  const stats = { total: 0, done: 0, inProgress: 0, overdue: 0 };
  for (const issue of ctx.storage.all('issues')) {
    if (issue.projectId !== project.id || issue.type === 'EPIC') continue;
    stats.total++;
    if (issue.status === 'DONE') stats.done++;
    else if (ACTIVE_STATUSES.includes(issue.status)) stats.inProgress++;
    if (isOverdue(issue, today)) stats.overdue++;
  }
  const active = ctx.storage.all('sprints').find((s) => s.projectId === project.id && s.status === 'ACTIVE');
  return { ...project, stats, activeSprintId: active?.id ?? null };
}

export function createProject(
  ctx: AppContext,
  actor: MemberRecord,
  input: z.output<typeof createProjectSchema>,
): Promise<Project> {
  return ctx.storage.transact('create project', (tx) => {
    if (tx.all('projects').some((p) => p.key === input.key))
      throw conflict(`The key ${input.key} is already in use`, 'KEY_TAKEN', {
        fields: { key: 'Already in use' },
      });
    const leadId = input.leadId ?? actor.id;
    requireActiveMember(tx, leadId);
    if (input.status === 'ARCHIVED') throw badRequest('A new project cannot start archived');
    const project: Project = {
      id: newId('prj'),
      key: input.key,
      name: input.name,
      description: input.description ?? null,
      status: input.status ?? 'ACTIVE',
      leadId,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      components: input.components ?? [],
      issueCounter: 0,
      createdBy: actor.id,
      createdAt: tx.now,
      updatedAt: tx.now,
      archivedAt: null,
      version: 1,
    };
    recordActivity(tx, {
      actorId: actor.id,
      type: 'PROJECT_CREATED',
      summary: `created the project ${project.name}`,
      projectId: project.id,
    });
    return tx.put('projects', project);
  });
}

export function updateProject(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  { version, ...patch }: z.output<typeof updateProjectSchema>,
): Promise<Project> {
  return ctx.storage.transact('update project', (tx) => {
    const current = findProject(tx, idOrKey);
    if (current.version !== version) throw versionConflict(current.name);

    const archiving = patch.status === 'ARCHIVED' && current.status !== 'ARCHIVED';
    const restoring =
      patch.status !== undefined && patch.status !== 'ARCHIVED' && current.status === 'ARCHIVED';
    if ((archiving || restoring) && !canArchiveProject(actor, current))
      throw forbidden('Only the owner, the project lead or its creator can archive or restore it');
    if (current.status === 'ARCHIVED' && !restoring) requireOpenProject(tx, current.id);
    if (archiving && tx.all('sprints').some((s) => s.projectId === current.id && s.status === 'ACTIVE'))
      throw conflict('Complete the active sprint before archiving this project', 'SPRINT_ACTIVE');
    if (patch.leadId && patch.leadId !== current.leadId) requireActiveMember(tx, patch.leadId);

    const next: Project = { ...current };
    const changes: FieldChange[] = [];
    const set = <K extends keyof typeof patch & keyof Project>(
      field: K,
      show: (value: Project[K]) => string | null,
    ) => {
      const value = patch[field] as Project[K] | undefined;
      if (value === undefined || JSON.stringify(value) === JSON.stringify(current[field])) return;
      next[field] = value;
      changes.push({ field, from: show(current[field]), to: show(value) });
    };
    set('name', (v) => v);
    set('status', (v) => PROJECT_STATUS_LABELS[v]);
    set('leadId', (v) => tx.get('members', v)?.name ?? null);
    set('startDate', (v) => v);
    set('endDate', (v) => v);
    set('components', (v) => v.join(', ') || null);
    set('description', () => null);
    if (next.startDate && next.endDate && next.startDate > next.endDate)
      throw badRequest('End date must be on or after the start date');
    if (!changes.length) return current;

    next.version = current.version + 1;
    next.updatedAt = tx.now;
    if (archiving) next.archivedAt = tx.now;
    if (restoring) next.archivedAt = null;
    recordActivity(tx, {
      actorId: actor.id,
      type: archiving ? 'PROJECT_ARCHIVED' : restoring ? 'PROJECT_RESTORED' : 'PROJECT_UPDATED',
      summary: `${archiving ? 'archived' : restoring ? 'restored' : 'updated'} the project ${next.name}`,
      projectId: current.id,
      changes,
    });
    return tx.put('projects', next);
  });
}
