import type { Role } from './constants';
import type { AppConfig, Attachment, Comment, Issue, Project, Worklog } from './records';

const OWNER_ONLY = [
  'workspace.manage',
  'config.manage',
  'team.manage',
  'storage.manage',
  'backups.manage',
  'trash.purge',
] as const;
const EVERYONE = [
  'team.view',
  'projects.view',
  'projects.write',
  'issues.write',
  'comments.write',
  'worklogs.write',
  'attachments.write',
  'reports.view',
] as const;

export type Permission = (typeof OWNER_ONLY)[number] | (typeof EVERYONE)[number];

const GRANTS: Record<Role, ReadonlySet<string>> = {
  OWNER: new Set([...OWNER_ONLY, ...EVERYONE]),
  MEMBER: new Set(EVERYONE),
};

export interface Actor {
  id: string;
  role: Role;
}

export const can = (actor: Pick<Actor, 'role'>, permission: Permission) => GRANTS[actor.role].has(permission);

const isOwner = (actor: Actor) => actor.role === 'OWNER';

export const canManageSprints = (actor: Actor, config: Pick<AppConfig, 'membersManageSprints'>) =>
  isOwner(actor) || config.membersManageSprints;
export const canArchiveProject = (actor: Actor, project: Pick<Project, 'leadId' | 'createdBy'>) =>
  isOwner(actor) || project.leadId === actor.id || project.createdBy === actor.id;
export const canDeleteIssue = (actor: Actor, issue: Pick<Issue, 'reporterId'>) =>
  isOwner(actor) || issue.reporterId === actor.id;
/** Whoever may delete an issue may also bring it back. */
export const canRestoreIssue = canDeleteIssue;
export const canEditComment = (actor: Actor, comment: Pick<Comment, 'authorId'>) =>
  comment.authorId === actor.id;
export const canDeleteComment = (actor: Actor, comment: Pick<Comment, 'authorId'>) =>
  isOwner(actor) || comment.authorId === actor.id;
export const canEditWorklog = (actor: Actor, worklog: Pick<Worklog, 'memberId'>) =>
  isOwner(actor) || worklog.memberId === actor.id;
export const canDeleteAttachment = (actor: Actor, attachment: Pick<Attachment, 'uploadedBy'>) =>
  isOwner(actor) || attachment.uploadedBy === actor.id;
