import { updateEmailSettingsSchema, type NotificationList } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { notFound } from '../../lib/errors';
import { currentMember, param, parse } from '../../lib/http';
import { requirePermission } from '../../middleware/auth';
import { limiter } from '../../middleware/security';
import { emailSettings, sendTestEmail, updateEmailTopics } from './email.service';

/** Members only ever see and change their own inbox. */
export function notificationsRouter(ctx: AppContext): Router {
  const router = Router();
  const read = (memberId: string): NotificationList => {
    const items = ctx.storage.get('notifications', memberId)?.items ?? [];
    return { items, unread: items.filter((n) => !n.readAt).length };
  };

  router.get('/', (req, res) => {
    res.json(read(currentMember(req).id));
  });
  router.get('/email', (req, res) => {
    res.json(emailSettings(ctx, currentMember(req)));
  });
  router.put('/email', async (req, res) => {
    const { topics } = parse(updateEmailSettingsSchema, req.body);
    res.json(await updateEmailTopics(ctx, currentMember(req), topics));
  });
  /** Goes to the owner's own address only. */
  router.post(
    '/email/test',
    requirePermission('workspace.manage'),
    limiter(ctx.env, { limit: 5 }),
    async (req, res) => {
      await sendTestEmail(ctx, currentMember(req));
      res.json({ ok: true });
    },
  );
  router.post('/read-all', async (req, res) => {
    const { id } = currentMember(req);
    await ctx.storage.transact('read notifications', (tx) => {
      const inbox = tx.get('notifications', id);
      if (inbox?.items.some((n) => !n.readAt))
        tx.put('notifications', {
          id,
          items: inbox.items.map((n) => ({ ...n, readAt: n.readAt ?? tx.now })),
        });
    });
    res.json(read(id));
  });
  router.patch('/:id/read', async (req, res) => {
    const { id } = currentMember(req);
    await ctx.storage.transact('read notification', (tx) => {
      const inbox = tx.get('notifications', id);
      const item = inbox?.items.find((n) => n.id === param(req));
      if (!inbox || !item) throw notFound('Notification');
      if (item.readAt) return;
      const items = inbox.items.map((n) => (n === item ? { ...n, readAt: tx.now } : n));
      tx.put('notifications', { id, items });
    });
    res.json(read(id));
  });
  return router;
}
