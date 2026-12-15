import { Button } from '@/components/ui/button';
import { Notice, Panel, Skeleton } from '@/components/ui/surface';
import { formatDateTime, plural } from '@/lib/format';
import { useBackupCopy, useCopyNow } from './api';

/** Says whether the backups would survive the loss of the storage account. */
export function SecondCopy() {
  const { data } = useBackupCopy(true);
  const copy = useCopyNow();
  if (!data) return <Skeleton className="h-24" />;
  return (
    <Panel
      title="Second copy"
      bodyClassName="flex flex-col gap-3 p-4 text-sm text-ink-2"
      actions={
        data.folder && (
          <Button size="sm" loading={copy.isPending || data.running} onClick={() => copy.mutate()}>
            Copy now
          </Button>
        )
      }
    >
      {!data.folder ? (
        <p className="max-w-prose">
          There is only one copy of your backups, in the same place as your data. Download one with all
          attached files now and then, or set <code className="font-mono text-xs">BACKUP_COPY_DIR</code> to a
          folder on another disk and Worknest does it for you.
        </p>
      ) : (
        <>
          {data.error && (
            <Notice tone="danger">
              The last copy did not work. Worknest tries again every 30 minutes.
              <span className="mt-1 block font-mono text-xs break-all">{data.error}</span>
            </Notice>
          )}
          <p>
            {data.newest
              ? `${plural(data.backups, 'backup')} with all attached files, the newest from ${formatDateTime(data.newest)}.`
              : 'Nothing was copied yet.'}
          </p>
          <p className="font-mono text-xs break-all text-ink-3">{data.folder}</p>
        </>
      )}
    </Panel>
  );
}
