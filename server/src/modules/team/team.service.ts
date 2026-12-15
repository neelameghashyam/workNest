import {
  ACTIVE_STATUSES,
  MAX_ACTIVE_MEMBERS,
  MAX_ACTIVE_USERS,
  addDays,
  startOfWeek,
  type CreatedInvitation,
  type InvitationPreview,
  type InvitationRecord,
  type InvitationView,
  type Member,
  type MemberRecord,
  type TeamStats,
} from '@worknest/shared';
import type { Request } from 'express';
import type { AppContext } from '../../context';
import type { ReadStore } from '../../integrations/storage/transaction';
import { newId, newToken, sha256 } from '../../lib/crypto';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import type { VerifiedIdentity } from '../auth/identity';
import { createSession, revokeSessions } from '../auth/session';
import { notify } from '../notifications/notifications.service';
import { getConfig, getWorkspace, workspaceToday } from '../settings/settings.service';

export function toMember({
  googleSub: _googleSub,
  emailTopics: _emailTopics,
  ...member
}: MemberRecord): Member {
  return member;
}

const isOpen = (invitation: InvitationRecord, now: string) =>
  invitation.status === 'PENDING' && invitation.expiresAt > now;

export function toInvitationView(invitation: InvitationRecord, now: string): InvitationView {
  const { id, email, status, invitedBy, createdAt, expiresAt, resolvedAt } = invitation;
  const expired = status === 'PENDING' && expiresAt <= now;
  return { id, email, status: expired ? 'EXPIRED' : status, invitedBy, createdAt, expiresAt, resolvedAt };
}

const activeMembers = (store: ReadStore) =>
  store.all('members').filter((m) => m.role === 'MEMBER' && m.status === 'ACTIVE').length;
const openInvitations = (store: ReadStore, now: string) =>
  store.all('invitations').filter((i) => isOpen(i, now)).length;

const teamFull = (
  message = `The team is full. Worknest allows one owner and ${MAX_ACTIVE_MEMBERS} members.`,
) => conflict(message, 'TEAM_FULL');

/** Open invitations hold a seat, so more invitations can never be sent than can be accepted. */
function requireFreeSeat(store: ReadStore, now: string) {
  if (activeMembers(store) >= MAX_ACTIVE_MEMBERS) throw teamFull();
  if (activeMembers(store) + openInvitations(store, now) >= MAX_ACTIVE_MEMBERS)
    throw teamFull('Every free seat has an open invitation. Revoke one first.');
}

export function createInvitation(
  ctx: AppContext,
  actor: MemberRecord,
  email: string,
): Promise<CreatedInvitation> {
  return ctx.storage.transact('invite member', (tx) => {
    const existing = tx.all('members').find((m) => m.email === email);
    if (existing)
      throw conflict(
        existing.status === 'ACTIVE'
          ? `${email} is already on the team`
          : `${email} was on the team before. Reactivate them instead.`,
        'ALREADY_MEMBER',
      );
    if (tx.all('invitations').some((i) => i.email === email && isOpen(i, tx.now)))
      throw conflict(`${email} already has an open invitation`, 'ALREADY_INVITED');
    requireFreeSeat(tx, tx.now);

    const token = newToken();
    const ttl = getConfig(tx).invitationTtlHours * 3_600_000;
    const invitation = tx.put('invitations', {
      id: newId('inv'),
      email,
      tokenHash: sha256(token),
      status: 'PENDING',
      invitedBy: actor.id,
      createdAt: tx.now,
      expiresAt: new Date(Date.parse(tx.now) + ttl).toISOString(),
      resolvedAt: null,
      memberId: null,
    });
    recordActivity(tx, { actorId: actor.id, type: 'MEMBER_INVITED', summary: `invited ${email}` });
    // The token sits after "#", which browsers never send to a server, so it stays out of access logs.
    return { invitation: toInvitationView(invitation, tx.now), link: `${ctx.env.appUrl}/invite#${token}` };
  });
}

export function revokeInvitation(ctx: AppContext, actor: MemberRecord, id: string): Promise<InvitationView> {
  return ctx.storage.transact('revoke invitation', (tx) => {
    const invitation = tx.get('invitations', id);
    if (!invitation) throw notFound('Invitation');
    if (invitation.status !== 'PENDING') throw conflict('This invitation is no longer open', 'INVITE_CLOSED');
    const next = tx.put('invitations', { ...invitation, status: 'REVOKED', resolvedAt: tx.now });
    recordActivity(tx, {
      actorId: actor.id,
      type: 'INVITATION_REVOKED',
      summary: `revoked the invitation for ${invitation.email}`,
    });
    return toInvitationView(next, tx.now);
  });
}

function findUsableInvitation(store: ReadStore, token: string, now: string): InvitationRecord {
  const tokenHash = sha256(token);
  const invitation = store.all('invitations').find((i) => i.tokenHash === tokenHash);
  if (!invitation) throw new AppError(404, 'INVITE_INVALID', 'This invitation link is not valid');
  if (invitation.status === 'REVOKED')
    throw new AppError(410, 'INVITE_REVOKED', 'This invitation was revoked');
  if (invitation.status === 'ACCEPTED')
    throw new AppError(410, 'INVITE_USED', 'This invitation has already been used');
  if (invitation.expiresAt <= now)
    throw new AppError(410, 'INVITE_EXPIRED', 'This invitation has expired. Ask the owner for a new one.');
  return invitation;
}

export function previewInvitation(ctx: AppContext, token: string): InvitationPreview {
  const invitation = findUsableInvitation(ctx.storage, token, ctx.clock().toISOString());
  return {
    workspaceName: getWorkspace(ctx.storage).name,
    email: invitation.email,
    invitedByName: ctx.storage.get('members', invitation.invitedBy)?.name ?? 'The owner',
    expiresAt: invitation.expiresAt,
  };
}

/** Consumes the invitation, creates the member and starts their session, all in one operation. */
export function acceptInvitation(
  ctx: AppContext,
  identity: VerifiedIdentity,
  token: string,
  req: Request,
): Promise<string> {
  return ctx.storage.transact('accept invitation', (tx) => {
    const invitation = findUsableInvitation(tx, token, tx.now);
    if (invitation.email !== identity.email)
      throw forbidden(
        `This invitation is for ${invitation.email}, but you signed in as ${identity.email}.`,
        'INVITE_EMAIL_MISMATCH',
      );
    if (tx.all('members').some((m) => m.googleSub === identity.sub || m.email === identity.email))
      throw conflict('This account is already on the team', 'ALREADY_MEMBER');
    if (activeMembers(tx) >= MAX_ACTIVE_MEMBERS) throw teamFull();

    const member: MemberRecord = tx.put('members', {
      id: newId('mem'),
      googleSub: identity.sub,
      email: identity.email,
      name: identity.name,
      avatarUrl: identity.avatarUrl,
      role: 'MEMBER',
      status: 'ACTIVE',
      weeklyCapacityMinutes: 2400,
      joinedAt: tx.now,
      deactivatedAt: null,
    });
    tx.put('invitations', { ...invitation, status: 'ACCEPTED', resolvedAt: tx.now, memberId: member.id });
    recordActivity(tx, { actorId: member.id, type: 'MEMBER_JOINED', summary: 'joined the team' });
    notify(
      tx,
      tx.all('members').map((m) => m.id),
      { type: 'MEMBER_JOINED', title: `${member.name} joined the team`, link: '/team', actorId: member.id },
    );
    return createSession(ctx, tx, member, req);
  });
}

export function updateMember(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  patch: { status?: 'ACTIVE' | 'DEACTIVATED' | undefined; weeklyCapacityMinutes?: number | undefined },
  options: { unassign?: boolean } = {},
): Promise<Member> {
  return ctx.storage.transact('update member', (tx) => {
    const member = tx.get('members', id);
    if (!member) throw notFound('Member');
    let next = member;

    if (patch.status && patch.status !== member.status) {
      if (member.role === 'OWNER') throw badRequest('The owner cannot be deactivated', 'OWNER_PROTECTED');
      const deactivating = patch.status === 'DEACTIVATED';
      if (deactivating) revokeSessions(tx, id);
      else requireFreeSeat(tx, tx.now);
      next = { ...next, status: patch.status, deactivatedAt: deactivating ? tx.now : null };
      recordActivity(tx, {
        actorId: actor.id,
        type: deactivating ? 'MEMBER_DEACTIVATED' : 'MEMBER_REACTIVATED',
        summary: `${deactivating ? 'deactivated' : 'reactivated'} ${member.name}`,
      });
    }

    if (options.unassign && member.role !== 'OWNER')
      for (const issue of tx.all('issues'))
        if (issue.assigneeId === id && issue.status !== 'DONE')
          tx.put('issues', { ...issue, assigneeId: null, updatedAt: tx.now, version: issue.version + 1 });

    const capacity = patch.weeklyCapacityMinutes;
    if (capacity !== undefined && capacity !== member.weeklyCapacityMinutes) {
      next = { ...next, weeklyCapacityMinutes: capacity };
      recordActivity(tx, {
        actorId: actor.id,
        type: 'MEMBER_UPDATED',
        summary: `changed the weekly capacity of ${member.name}`,
        changes: [{ field: 'capacity', from: `${member.weeklyCapacityMinutes}m`, to: `${capacity}m` }],
      });
    }
    return toMember(next === member ? member : tx.put('members', next));
  });
}

export function teamStats(ctx: AppContext): TeamStats {
  const { storage } = ctx;
  const now = ctx.clock();
  const weekStart = startOfWeek(workspaceToday(storage, now), getWorkspace(storage).weekStartsOn);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000).toISOString();
  const members = storage.all('members').filter((m) => m.status === 'ACTIVE');
  const issues = storage.all('issues').filter((i) => i.type !== 'EPIC');
  const worklogs = storage
    .all('worklogs')
    .filter((w) => w.date >= weekStart && w.date < addDays(weekStart, 7));
  const pending = openInvitations(storage, now.toISOString());
  return {
    activeUsers: members.length,
    maxUsers: MAX_ACTIVE_USERS,
    pendingInvitations: pending,
    seatsAvailable: Math.max(0, MAX_ACTIVE_MEMBERS - activeMembers(storage) - pending),
    members: members.map((m) => {
      const mine = issues.filter((i) => i.assigneeId === m.id);
      const open = mine.filter((i) => i.status !== 'DONE');
      return {
        memberId: m.id,
        openIssues: open.length,
        inProgress: open.filter((i) => ACTIVE_STATUSES.includes(i.status)).length,
        completedLast30Days: mine.filter((i) => i.completedAt && i.completedAt >= monthAgo).length,
        openEstimateMinutes: open.reduce((sum, i) => sum + (i.estimateMinutes ?? 0), 0),
        loggedThisWeek: worklogs.filter((w) => w.memberId === m.id).reduce((sum, w) => sum + w.minutes, 0),
        weeklyCapacityMinutes: m.weeklyCapacityMinutes,
      };
    }),
  };
}
