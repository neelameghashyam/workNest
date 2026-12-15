import type { StorageStatus } from '@worknest/shared';
import type { ReactNode } from 'react';
import { Page } from '@/app/page';
import { NotFound } from '@/app/errors';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import {
  Badge,
  EmptyState,
  ErrorState,
  Notice,
  Panel,
  Progress,
  SkeletonRows,
} from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { formatBytes, formatDateTime, timeAgo } from '@/lib/format';
import { useStorageAction, useStorageStatus } from './api';
import { ResetPanel } from './reset-panel';

const DRIVERS: Record<StorageStatus['driver'], string> = {
  'google-drive': 'Google Drive',
  'local-disk': 'Local disk',
  memory: 'Memory',
};
const COLLECTIONS: Record<string, string> = {
  system: 'Settings files',
  members: 'Members',
  invitations: 'Invitations',
  projects: 'Projects',
  issues: 'Issues',
  sprints: 'Sprints',
  comments: 'Comments',
  worklogs: 'Time entries',
  activity: 'Activity months',
  notifications: 'Inboxes',
  attachments: 'Attachments',
  trash: 'Trash',
  sessions: 'Sessions',
  recoveryLog: 'Recovery events',
};
const RECOVERY: Record<StorageStatus['recoveryLog'][number]['kind'], string> = {
  JOURNAL_REPLAYED: 'Unfinished change completed',
  RESTORE_COMPLETED: 'Backup restored',
  INDEX_REBUILT: 'Indexes rebuilt',
  CONFLICT_DETECTED: 'Outside change detected',
};

const Facts = ({ items }: { items: [string, ReactNode][] }) => (
  <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-y-2.5 px-4 py-3.5 text-sm">
    {items.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-ink-3">{label}</dt>
        <dd className="min-w-0 truncate">{value}</dd>
      </div>
    ))}
  </dl>
);
const ago = (at: string | null) => (at ? <span title={formatDateTime(at)}>{timeAgo(at)}</span> : 'Not yet');

function StateBadge({ status }: { status: StorageStatus }) {
  if (status.state === 'DEGRADED') return <Badge tone="danger">Needs attention</Badge>;
  if (status.state === 'STARTING') return <Badge tone="warn">Starting</Badge>;
  return status.connected ? <Badge tone="ok">Connected</Badge> : <Badge tone="warn">Unreachable</Badge>;
}

export function Component() {
  const { isOwner } = useSession();
  const { data, error, refetch } = useStorageStatus(10_000, isOwner);
  const act = useStorageAction();
  if (!isOwner) return <NotFound />;
  const recovering = act.isPending && act.variables === 'recover';
  return (
    <Page
      title="Storage"
      description="Where the workspace keeps its data, and whether every change has arrived there."
      actions={
        <ConfirmDialog
          trigger={<Button disabled={!data}>Rebuild indexes</Button>}
          title="Read everything again?"
          description="Worknest drops what it has in memory and reads every record from its own file. Nothing is changed or deleted. Saving pauses until it is done, which can take a few minutes for a large workspace."
          action="Rebuild"
          tone="primary"
          onConfirm={() => act.mutateAsync('rebuild-indexes')}
        />
      }
    >
      {error && !data ? (
        <Panel>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Panel>
      ) : !data ? (
        <Panel>
          <SkeletonRows />
        </Panel>
      ) : (
        <>
          {(data.state !== 'READY' || !data.connected || data.message) && (
            <Notice
              tone={data.state === 'DEGRADED' ? 'danger' : 'warn'}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <span>
                {data.message ?? 'The storage account did not answer.'}
                {data.state === 'DEGRADED' &&
                  ' Nothing is lost: the last change is kept and will be completed. New changes are refused until then.'}
              </span>
              <Button size="sm" loading={recovering} onClick={() => act.mutate('recover')}>
                Try again now
              </Button>
            </Notice>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Panel title="Connection" actions={<StateBadge status={data} />}>
              <Facts
                items={[
                  ['Stored in', DRIVERS[data.driver]],
                  ['Account', data.account ?? 'None'],
                  ['Running since', data.startedAt ? formatDateTime(data.startedAt) : 'Not started'],
                ]}
              />
              {data.quota && (
                <div className="border-t border-line px-4 py-3.5 text-sm">
                  <p className="mb-2 flex justify-between gap-3">
                    <span className="text-ink-3">Space used</span>
                    <span className="tnum">
                      {formatBytes(data.quota.usedBytes)}
                      {data.quota.limitBytes !== null && ` of ${formatBytes(data.quota.limitBytes)}`}
                    </span>
                  </p>
                  {data.quota.limitBytes !== null && (
                    <Progress value={data.quota.usedBytes} max={data.quota.limitBytes} label="Space used" />
                  )}
                </div>
              )}
            </Panel>
            <Panel title="Writing">
              <Facts
                items={[
                  ['Last change stored', ago(data.lastWriteAt)],
                  ['Last snapshot', ago(data.lastSnapshotAt)],
                  ['Waiting in line', data.queueDepth],
                  ['Unfinished changes', data.pendingOperations],
                ]}
              />
              <p className="border-t border-line px-4 py-3 text-xs text-ink-3">
                A change counts as saved only after the storage has confirmed it. An interrupted change is
                completed on the next start.
              </p>
            </Panel>
          </div>
          <Panel title="Records">
            <dl className="grid grid-cols-2 gap-x-8 px-4 py-2 text-sm sm:grid-cols-3">
              {Object.entries(data.records).map(([name, count]) => (
                <div key={name} className="flex h-8 items-center justify-between gap-3">
                  <dt className="text-ink-2">{COLLECTIONS[name] ?? name}</dt>
                  <dd className="tnum">{count}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Recovery log">
            {data.recoveryLog.length ? (
              <ul>
                {data.recoveryLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline gap-x-3 border-b border-line px-4 py-2.5 text-sm last:border-0"
                  >
                    <span className="font-medium">{RECOVERY[entry.kind]}</span>
                    <span className="min-w-0 flex-1 text-ink-2">{entry.detail}</span>
                    <time dateTime={entry.at} className="text-xs text-ink-3">
                      {formatDateTime(entry.at)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact title="Nothing had to be recovered" />
            )}
          </Panel>
          <ResetPanel place={DRIVERS[data.driver]} />
        </>
      )}
    </Page>
  );
}
