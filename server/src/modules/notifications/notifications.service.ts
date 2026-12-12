import type { Issue, Notification, NotificationType } from '@worknest/shared';
import type { Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';

const INBOX_LIMIT = 200;

interface NewNotification {
  type: NotificationType;
  title: string;
  detail?: string;
  link: string;
  issueId?: string | null;
  actorId: string | null;
  /** Fixed id for reminders, so the same reminder is never delivered twice. */
  dedupeId?: string;
}

/** Adds a notification to each recipient's inbox. People are never notified about their own actions. */
export function notify(tx: Transaction, recipients: Iterable<string | null>, input: NewNotification): number {
  let delivered = 0;
  for (const memberId of new Set(recipients)) {
    if (!memberId || memberId === input.actorId || tx.get('members', memberId)?.status !== 'ACTIVE') continue;
    const inbox = tx.get('notifications', memberId);
    const items = inbox?.items ?? [];
    if (input.dedupeId && items.some((n) => n.id === input.dedupeId)) continue;
    const item: Notification = {
      id: input.dedupeId ?? newId('ntf'),
      type: input.type,
      title: input.title,
      detail: input.detail ?? '',
      link: input.link,
      issueId: input.issueId ?? null,
      actorId: input.actorId,
      createdAt: tx.now,
      readAt: null,
    };
    tx.put('notifications', { id: memberId, items: [item, ...items].slice(0, INBOX_LIMIT) });
    delivered++;
  }
  return delivered;
}

export const issueLink = (issue: Pick<Issue, 'key'>) => `/issues/${issue.key}`;
