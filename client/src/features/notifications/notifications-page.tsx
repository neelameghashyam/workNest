import { Bell } from 'lucide-react';
import { useState } from 'react';
import { Page } from '@/app/page';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { useMarkRead, useNotifications } from './api';
import { NotificationItems } from './notification-list';

export function Component() {
  const { data, error, refetch } = useNotifications();
  const markRead = useMarkRead();
  const [show, setShow] = useState<'all' | 'unread'>('all');
  const items = data?.items.filter((n) => show === 'all' || !n.readAt);
  return (
    <Page
      title="Notifications"
      description="Assignments, mentions, comments, deadlines and sprint changes that concern you."
      actions={
        <>
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: 'all', label: 'All' },
              { value: 'unread', label: 'Unread' },
            ]}
          />
          <Button disabled={!data?.unread} onClick={() => markRead.mutate('all')}>
            Mark all as read
          </Button>
        </>
      }
    >
      <Panel>
        {error && !data ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !items ? (
          <SkeletonRows />
        ) : items.length ? (
          <NotificationItems items={items} />
        ) : (
          <EmptyState icon={Bell} title={show === 'unread' ? 'You are up to date' : 'No notifications yet'}>
            {show === 'unread'
              ? 'Everything has been read.'
              : 'You hear about work that is assigned to you, mentions you, or is about to be late.'}
          </EmptyState>
        )}
      </Panel>
    </Page>
  );
}
