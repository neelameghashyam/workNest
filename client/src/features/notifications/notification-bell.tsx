import { Bell } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/menu';
import { EmptyState } from '@/components/ui/surface';
import { useMarkRead, useNotifications } from './api';
import { NotificationItems } from './notification-list';

const LATEST = 8;

export function NotificationBell() {
  const { data } = useNotifications();
  const markRead = useMarkRead();
  const [open, setOpen] = useState(false);
  const unread = data?.unread ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        >
          <Bell />
          {unread > 0 && (
            <span
              aria-hidden
              className="tnum absolute top-0 right-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] leading-none font-medium text-on-accent"
            >
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(24rem,calc(100vw-1.5rem))] p-0"
        aria-label="Notifications"
      >
        <div className="flex h-11 items-center justify-between border-b border-line px-4">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {unread > 0 && (
            <Button variant="link" size="sm" onClick={() => markRead.mutate('all')}>
              Mark all as read
            </Button>
          )}
        </div>
        <div className="max-h-[min(26rem,60vh)] overflow-y-auto">
          {data?.items.length ? (
            <NotificationItems items={data.items.slice(0, LATEST)} onOpen={() => setOpen(false)} />
          ) : (
            <EmptyState compact title="You are up to date" />
          )}
        </div>
        <Link
          to="/notifications"
          onClick={() => setOpen(false)}
          className="block border-t border-line px-4 py-2.5 text-center text-sm text-ink-2 hover:bg-sunken hover:text-ink"
        >
          All notifications
        </Link>
      </PopoverContent>
    </Popover>
  );
}
