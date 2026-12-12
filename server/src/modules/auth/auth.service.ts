import type { MemberRecord, PendingIdentity, SessionInfo } from '@worknest/shared';
import type { Request } from 'express';
import type { AppContext } from '../../context';
import { newId, safeEqual } from '../../lib/crypto';
import { conflict, forbidden } from '../../lib/errors';
import { csrfTokenFor } from '../../middleware/security';
import { recordActivity } from '../activity/activity.service';
import { defaultConfig } from '../settings/defaults';
import { getConfig, getWorkspace } from '../settings/settings.service';
import { toMember } from '../team/team.service';
import type { VerifiedIdentity } from './identity';
import { createSession } from './session';

export const toPendingIdentity = ({ email, name, avatarUrl }: VerifiedIdentity): PendingIdentity => ({
  email,
  name,
  avatarUrl,
});

/** Starts a session for an existing member. Returns null when the account is not a member. */
export async function signIn(
  ctx: AppContext,
  identity: VerifiedIdentity,
  req: Request,
): Promise<string | null> {
  const known = ctx.storage.all('members').find((m) => m.googleSub === identity.sub);
  if (!known) return null;
  return ctx.storage.transact('sign in', (tx) => {
    const member = tx.get('members', known.id);
    if (member?.status !== 'ACTIVE')
      throw forbidden('Your access to this workspace was removed', 'DEACTIVATED');
    const { name, email, avatarUrl } = identity;
    if (member.name !== name || member.email !== email || member.avatarUrl !== avatarUrl)
      tx.put('members', { ...member, name, email, avatarUrl });
    return createSession(ctx, tx, member, req);
  });
}

/** Creates the workspace and its only owner. Works exactly once. */
export function bootstrap(
  ctx: AppContext,
  identity: VerifiedIdentity,
  input: { token: string; workspaceName: string; timezone: string },
  req: Request,
): Promise<string> {
  return ctx.storage.transact('create workspace', (tx) => {
    if (tx.system('workspace') || tx.all('members').length)
      throw conflict('This workspace already has an owner', 'ALREADY_INITIALIZED');
    if (!safeEqual(input.token, ctx.setupCode))
      throw forbidden('That setup code is not correct', 'BAD_SETUP_CODE');
    if (ctx.env.ownerEmail && ctx.env.ownerEmail !== identity.email)
      throw forbidden('This Google account is not the configured owner', 'NOT_OWNER_EMAIL');
    const owner: MemberRecord = tx.put('members', {
      id: newId('mem'),
      googleSub: identity.sub,
      email: identity.email,
      name: identity.name,
      avatarUrl: identity.avatarUrl,
      role: 'OWNER',
      status: 'ACTIVE',
      weeklyCapacityMinutes: 2400,
      joinedAt: tx.now,
      deactivatedAt: null,
    });
    tx.putSystem('workspace', {
      id: newId('wsp'),
      name: input.workspaceName,
      ownerId: owner.id,
      timezone: input.timezone,
      weekStartsOn: 1,
      createdAt: tx.now,
      updatedAt: tx.now,
    });
    tx.putSystem('app-config', defaultConfig());
    recordActivity(tx, { actorId: owner.id, type: 'WORKSPACE_CREATED', summary: 'created the workspace' });
    return createSession(ctx, tx, owner, req);
  });
}

export function sessionInfo(ctx: AppContext, auth: NonNullable<Request['auth']>): SessionInfo {
  return {
    member: toMember(auth.member),
    workspace: getWorkspace(ctx.storage),
    config: getConfig(ctx.storage),
    csrfToken: csrfTokenFor(ctx.env, auth.sessionId),
    expiresAt: auth.expiresAt,
  };
}
