import type { BackupListItem } from '@worknest/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { ErrorState, Notice, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useSession } from '@/features/auth/session';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { isDeferred } from '@/lib/query';
import { cn } from '@/lib/utils';
import { useRestoreBackup, useRestorePreview } from './api';

const NAMES: Record<string, string> = {
  members: 'Members',
  projects: 'Projects',
  issues: 'Issues',
  sprints: 'Sprints',
  comments: 'Comments',
  worklogs: 'Time entries',
  activity: 'Activity months',
  notifications: 'Inboxes',
  attachments: 'Attachments',
  trash: 'Trash',
};

/** Shows what a restore would do before it can be confirmed with the workspace name. */
export function RestoreDialog({ backup, onClose }: { backup: BackupListItem; onClose: () => void }) {
  const { workspace } = useSession();
  const { data, error, refetch, isFetching } = useRestorePreview(backup.id);
  const restore = useRestoreBackup();
  const [name, setName] = useState('');
  const confirmed = name.trim() === workspace.name;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!confirmed || !data?.valid || !data.meta) return;
    restore.mutate(
      { id: backup.id, confirm: name.trim(), checksum: data.meta.checksum },
      { onSuccess: onClose, onError: (e) => isDeferred(e) && onClose() },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !restore.isPending && onClose()}>
      <DialogContent title={`Restore the backup of ${formatDateTime(backup.createdAt)}`} className="max-w-xl">
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !data || isFetching ? (
          <SkeletonRows rows={6} />
        ) : !data.valid ? (
          <>
            <DialogBody>
              <Notice tone="danger">
                <p className="font-medium">This backup cannot be restored. Nothing was changed.</p>
                <ul className="mt-1 list-disc pl-4">
                  {data.problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </Notice>
            </DialogBody>
            <DialogFooter>
              <Button onClick={onClose}>Close</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="flex min-h-0 flex-col">
            <DialogBody className="flex flex-col gap-4">
              {restore.error && !isDeferred(restore.error) && (
                <Notice tone="danger">{errorMessage(restore.error)}</Notice>
              )}
              <p className="text-sm text-ink-2">
                The file is complete and undamaged. Restoring it puts the settings back and replaces today’s
                data as shown below. Current members keep their access, and the activity log keeps everything
                recorded since.
              </p>
              <div className="rounded-md border border-line">
                <Table>
                  <thead>
                    <tr>
                      <Th>Data</Th>
                      <Th className="text-right">Come back</Th>
                      <Th className="text-right">Change</Th>
                      <Th className="text-right">Are removed</Th>
                      <Th className="text-right">Stay the same</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.changes.map((row) => (
                      <Tr key={row.collection}>
                        <Td className="h-8">{NAMES[row.collection] ?? row.collection}</Td>
                        {([row.added, row.changed, row.removed, row.unchanged] as const).map((count, i) => (
                          <Td
                            key={i}
                            className={cn(
                              'tnum h-8 text-right',
                              count === 0 || i === 3 ? 'text-ink-3' : 'font-medium',
                              i === 2 && count > 0 && 'text-danger',
                            )}
                          >
                            {count}
                          </Td>
                        ))}
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </div>
              {data.warnings.map((warning) => (
                <Notice key={warning} tone="warn">
                  {warning}
                </Notice>
              ))}
              <Field
                label={`Type “${workspace.name}” to confirm`}
                hint="A backup of the current data is made first, so this can be undone."
              >
                {(props) => (
                  <Input
                    {...props}
                    autoComplete="off"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                )}
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button onClick={onClose} disabled={restore.isPending}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" disabled={!confirmed} loading={restore.isPending}>
                Replace current data
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
