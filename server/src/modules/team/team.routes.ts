import { createInvitationSchema, invitationTokenSchema, updateMemberSchema } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { notFound, unauthorized } from '../../lib/errors';
import { currentMember, param, parse } from '../../lib/http';
import { requireMember, requirePermission } from '../../middleware/auth';
import { limiter } from '../../middleware/security';
import { clearPendingIdentity, readPendingIdentity } from '../auth/auth.routes';
import { sendSession } from '../auth/session';
import {
  acceptInvitation,
  createInvitation,
  previewInvitation,
  revokeInvitation,
  teamStats,
  toInvitationView,
  toMember,
  updateMember,
} from './team.service';

export function teamRouter(ctx: AppContext): Router {
  const router = Router();
  const strict = limiter(ctx.env, { limit: 20 });
  const manage = requirePermission('team.manage');

  // These two are reachable before someone is a member. The token itself is the credential.
  router.post('/invitations/preview', strict, (req, res) => {
    res.json(previewInvitation(ctx, parse(invitationTokenSchema, req.body).token));
  });
  router.post('/invitations/accept', strict, async (req, res) => {
    const { token } = parse(invitationTokenSchema, req.body);
    const identity = readPendingIdentity(ctx, req);
    if (!identity) throw unauthorized('Sign in with Google first');
    const session = await acceptInvitation(ctx, identity, token, req);
    clearPendingIdentity(ctx, res);
    sendSession(ctx, res, session);
    res.status(201).json({ ok: true });
  });

  router.use(requireMember);

  router.get('/members', (_req, res) => {
    const members = ctx.storage.all('members').map(toMember);
    res.json(members.sort((a, b) => a.joinedAt.localeCompare(b.joinedAt)));
  });
  router.get('/members/:id', (req, res) => {
    const member = ctx.storage.get('members', param(req));
    if (!member) throw notFound('Member');
    res.json(toMember(member));
  });
  router.get('/stats', (_req, res) => {
    res.json(teamStats(ctx));
  });

  router.get('/invitations', manage, (_req, res) => {
    const now = ctx.clock().toISOString();
    const invitations = ctx.storage.all('invitations').map((i) => toInvitationView(i, now));
    res.json(invitations.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  });
  router.post('/invitations', manage, strict, async (req, res) => {
    const { email } = parse(createInvitationSchema, req.body);
    res.status(201).json(await createInvitation(ctx, currentMember(req), email));
  });
  router.post('/invitations/:id/revoke', manage, async (req, res) => {
    res.json(await revokeInvitation(ctx, currentMember(req), param(req)));
  });
  router.patch('/members/:id', manage, async (req, res) => {
    const patch = parse(updateMemberSchema, req.body);
    res.json(await updateMember(ctx, currentMember(req), param(req), patch));
  });
  /** Removes someone's access and unassigns their open work. Their history stays. */
  router.delete('/members/:id', manage, async (req, res) => {
    const patch = { status: 'DEACTIVATED' as const };
    res.json(await updateMember(ctx, currentMember(req), param(req), patch, { unassign: true }));
  });

  return router;
}
