import type { NotificationList } from '@worknest/shared';
import { Router } from 'express';
import type { AppContext } from '../../context';
import { notFound } from '../../lib/errors';
import { currentMember, param } from '../../lib/http';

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
