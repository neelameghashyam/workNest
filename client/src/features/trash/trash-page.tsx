import { TRASH_DAYS, can, canRestoreIssue, type TrashItem } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { Page } from '@/app/page';
import { TypeIcon } from '@/components/common/glyphs';
import { MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useSession } from '@/features/auth/session';
import { api } from '@/lib/api';
import { plural, timeAgo } from '@/lib/format';
import { poll, refreshWork } from '@/lib/query';
import { reportRestored, restoreItem } from './undo';

const daysLeft = (item: TrashItem) =>
  Math.max(1, Math.ceil((Date.parse(item.expiresAt) - Date.now()) / 86_400_000));

const contents = ({ subtasks, comments, attachments }: TrashItem) =>
  [
    subtasks && plural(subtasks, 'subtask'),
    comments && plural(comments, 'comment'),
    attachments && plural(attachments, 'file'),
  ]
    .filter(Boolean)
    .join(', ');

export function Component() {
  const { member } = useSession();
  const { data, error, refetch } = useQuery({
    queryKey: ['trash'],
    queryFn: () => api.get<TrashItem[]>('/trash'),
    refetchInterval: poll,
  });
  const restore = useMutation({
    mutationFn: restoreItem,
    onSuccess: reportRestored,
    onSettled: () => void refreshWork(),
  });
  const purge = useMutation({
    mutationFn: (id: string) => api.delete(`/trash/${id}`),
    onSettled: () => void refreshWork(),
  });
  const mayPurge = can(member, 'trash.purge');
  return (
    <Page title="Trash" description={`Deleted issues are kept for ${TRASH_DAYS} days.`}>
      <Panel>
        {error && !data ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : !data ? (
          <SkeletonRows />
        ) : data.length === 0 ? (
          <EmptyState icon={Trash2} title="The trash is empty">
            Deleted issues wait here with their comments, files and logged time, in case you need them back.
          </EmptyState>
        ) : (
          <Table className="sm:min-w-160">
            <thead>
              <tr>
                <Th>Issue</Th>
                <Th className="max-sm:hidden">Deleted</Th>
                <Th className="max-sm:hidden">Time left</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => {
                const { issue } = item;
                const inside = contents(item);
                return (
                  <Tr key={item.id}>
                    <Td className="py-2">
                      <span className="flex items-start gap-2">
                        <span className="flex shrink-0 items-center gap-1.5 pt-0.5 font-mono text-xs text-ink-3">
                          <TypeIcon type={issue.type} label /> {issue.key}
                        </span>
                        <span className="min-w-0 break-words">
                          {issue.title}
                          {inside && <span className="block text-xs text-ink-3">With {inside}</span>}
                          <span className="block text-xs text-ink-3 sm:hidden">
                            {timeAgo(item.deletedAt)}, {plural(daysLeft(item), 'day')} left
                          </span>
                        </span>
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-2 max-sm:hidden">
                      {timeAgo(item.deletedAt)} by <MemberName id={item.deletedBy} />
                    </Td>
                    <Td className="tnum whitespace-nowrap text-ink-2 max-sm:hidden">
                      {plural(daysLeft(item), 'day')}
                    </Td>
                    <Td>
                      <span className="flex items-center justify-end gap-1">
                        {canRestoreIssue(member, item) && (
                          <Button
                            size="sm"
                            aria-label={`Restore ${issue.key}`}
                            loading={restore.isPending && restore.variables === item.id}
                            disabled={restore.isPending}
                            onClick={() => restore.mutate(item.id)}
                          >
                            Restore
                          </Button>
                        )}
                        {mayPurge && (
                          <ConfirmDialog
                            trigger={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Delete ${issue.key} for good`}
                              >
                                <Trash2 />
                              </Button>
                            }
                            title={`Delete ${issue.key} for good?`}
                            description={`"${issue.title}" and everything in it is removed now. This cannot be undone.`}
                            action="Delete for good"
                            onConfirm={() => purge.mutateAsync(item.id)}
                          />
                        )}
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
