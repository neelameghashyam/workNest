import type { BackupKind, BackupListItem } from '@worknest/shared';
import { Archive, Download, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { NotFound } from '@/app/errors';
import { Page } from '@/app/page';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useConfig, useSession } from '@/features/auth/session';
import { formatBytes, formatDateTime } from '@/lib/format';
import { backupHref, useBackups, useCreateBackup, useDeleteBackup, useImportBackup } from './api';
import { SecondCopy } from './second-copy';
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
            accept="application/json,.json,application/zip,.zip"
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
            you can restore. The download can include all attached files as well.
          </EmptyState>
        ) : (
          <Table className="sm:min-w-140">
            <thead>
              <tr>
                <Th>Created</Th>
                <Th className="max-sm:hidden">Kind</Th>
                <Th className="text-right max-sm:hidden">Size</Th>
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
                    <Td className="tnum font-medium whitespace-nowrap max-sm:py-1.5">
                      {at}
                      <span className="block text-xs font-normal text-ink-3 sm:hidden">
                        {KINDS[backup.kind]}, {formatBytes(backup.sizeBytes)}
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-2 max-sm:hidden">{KINDS[backup.kind]}</Td>
                    <Td className="tnum text-right whitespace-nowrap max-sm:hidden">
                      {formatBytes(backup.sizeBytes)}
                    </Td>
                    <Td>
                      <span className="flex items-center justify-end gap-1">
                        <Button size="sm" onClick={() => setRestoring(backup)}>
                          Restore…
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon-sm" aria-label={`Download backup of ${at}`}>
                              <Download />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <a href={backupHref(backup.id, 'archive')} download>
                                Everything, with attached files
                              </a>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <a href={backupHref(backup.id, 'download')} download>
                                Data only
                              </a>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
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
      <SecondCopy />
    </Page>
  );
}
