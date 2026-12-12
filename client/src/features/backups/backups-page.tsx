import type { BackupKind, BackupListItem } from '@worknest/shared';
import { Archive, Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { NotFound } from '@/app/errors';
import { Page } from '@/app/page';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useConfig, useSession } from '@/features/auth/session';
import { formatBytes, formatDateTime } from '@/lib/format';
import { backupHref, useBackups, useCreateBackup, useDeleteBackup, useImportBackup } from './api';
import { RestoreDialog } from './restore-dialog';

const KINDS: Record<BackupKind, string> = {
  MANUAL: 'Made by hand',
  DAILY: 'Daily',
  PRE_RESTORE: 'Before a restore',
};

export function Component() {
  const { isOwner } = useSession();
  const { dailyBackups } = useConfig();
  const { data, error, refetch } = useBackups(isOwner);
  const create = useCreateBackup();
  const load = useImportBackup();
  const remove = useDeleteBackup();
  const file = useRef<HTMLInputElement>(null);
  const [restoring, setRestoring] = useState<BackupListItem | null>(null);
  if (!isOwner) return <NotFound />;
  return (
    <Page
      title="Backups"
      description={
        <>
          {dailyBackups ? 'Made every day and kept for two weeks.' : 'Daily backups are switched off.'}{' '}
          <Link to="/settings?section=data" className="underline hover:text-ink">
            Change
          </Link>
        </>
      }
      actions={
        <>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Backup file"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) load.mutate(chosen);
              e.target.value = '';
            }}
          />
          <Button loading={load.isPending} onClick={() => file.current?.click()}>
            <Upload /> Import file
          </Button>
          <Button variant="primary" loading={create.isPending} onClick={() => create.mutate()}>
            Back up now
          </Button>
        </>
      }
    >
      {restoring && <RestoreDialog backup={restoring} onClose={() => setRestoring(null)} />}
      <Panel>
        {error && !data ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <SkeletonRows />
        ) : data.length === 0 ? (
          <EmptyState icon={Archive} title="No backups yet">
            A backup holds projects, issues, comments, time entries, activity and settings in one file that
            you can download and restore. Attached files stay in storage and are not part of it.
          </EmptyState>
        ) : (
          <Table className="min-w-140">
            <thead>
              <tr>
                <Th>Created</Th>
                <Th>Kind</Th>
                <Th className="text-right">Size</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.map((backup) => {
                const at = formatDateTime(backup.createdAt);
                return (
                  <Tr key={backup.id}>
                    <Td className="tnum font-medium whitespace-nowrap">{at}</Td>
                    <Td className="whitespace-nowrap text-ink-2">{KINDS[backup.kind]}</Td>
                    <Td className="tnum text-right whitespace-nowrap">{formatBytes(backup.sizeBytes)}</Td>
                    <Td>
                      <span className="flex items-center justify-end gap-1">
                        <Button size="sm" onClick={() => setRestoring(backup)}>
                          Restore…
                        </Button>
                        <Button
                          asChild
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Download backup of ${at}`}
                        >
                          <a href={backupHref(backup.id)} download>
                            <Download />
                          </a>
                        </Button>
                        <ConfirmDialog
                          trigger={
                            <Button variant="ghost" size="icon-sm" aria-label={`Delete backup of ${at}`}>
                              <Trash2 />
                            </Button>
                          }
                          title="Delete this backup?"
                          description={`The backup of ${at} is removed for good. Your current data is not affected.`}
                          action="Delete"
                          onConfirm={() => remove.mutateAsync(backup.id)}
                        />
                      </span>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Panel>
    </Page>
  );
}
