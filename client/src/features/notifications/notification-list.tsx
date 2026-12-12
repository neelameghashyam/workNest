import type { Notification, NotificationType } from '@worknest/shared';
import {
  AtSign,
  CalendarClock,
  CircleCheckBig,
  MessageSquare,
  MoveRight,
  Repeat,
  TriangleAlert,
  UserRound,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { useIssueHref } from '@/features/issues/issue-link';
import { timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useMarkRead } from './api';

const ICONS: Record<NotificationType, LucideIcon> = {
  ISSUE_ASSIGNED: UserRound,
  COMMENT: MessageSquare,
  MENTION: AtSign,
  STATUS_CHANGED: MoveRight,
  DUE_SOON: CalendarClock,
  OVERDUE: TriangleAlert,
  SPRINT_STARTED: Repeat,
  SPRINT_COMPLETED: CircleCheckBig,
  MEMBER_JOINED: UserRoundPlus,
};

export function NotificationItems({ items, onOpen }: { items: Notification[]; onOpen?: () => void }) {
  const markRead = useMarkRead();
  const issueHref = useIssueHref();
  return (
    <ul>
      {items.map((item) => {
        const Icon = ICONS[item.type];
        const issueKey = /^\/issues\/([^/]+)$/.exec(item.link)?.[1];
        return (
          <li key={item.id} className="border-b border-line last:border-0">
            <Link
              to={issueKey ? issueHref(issueKey) : item.link}
              className="flex gap-3 px-4 py-2.5 hover:bg-sunken focus-visible:outline-offset-[-2px]"
              onClick={() => {
                if (!item.readAt) markRead.mutate(item.id);
                onOpen?.();
              }}
            >
              <Icon
                aria-hidden
                className={cn('mt-0.5 size-4 shrink-0 text-ink-3', item.type === 'OVERDUE' && 'text-danger')}
              />
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm', item.readAt ? 'text-ink-2' : 'font-medium')}>
                  {item.title}
                </span>
                {item.detail && <span className="block truncate text-xs text-ink-3">{item.detail}</span>}
              </span>
              <time dateTime={item.createdAt} className="shrink-0 text-xs text-ink-3">
                {timeAgo(item.createdAt)}
              </time>
              <span
                className={cn('mt-1.5 size-2 shrink-0 rounded-full bg-accent', item.readAt && 'invisible')}
              >
                {!item.readAt && <span className="sr-only">Unread</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
