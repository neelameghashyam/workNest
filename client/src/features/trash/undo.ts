import type { RestoredIssue, TrashItem } from '@worknest/shared';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { plural } from '@/lib/format';
import { isDeferred, refreshWork } from '@/lib/query';

export const restoreItem = (id: string) => api.post<RestoredIssue>(`/trash/${id}/restore`);

/** Says what was restored, and what could not come back as it was. */
export function reportRestored({ issue, notes }: RestoredIssue) {
  toast.success(`${issue.key} restored`, {
    ...(notes.length ? { description: `${notes.join('. ')}.`, duration: 10_000 } : {}),
  });
}

/** Tells that issues were deleted and offers to take it back right away. */
export function offerUndo(items: TrashItem[]) {
  const undo = async () => {
    try {
      for (const { id } of items) reportRestored(await restoreItem(id));
    } catch (error) {
      if (isDeferred(error)) toast.warning(errorMessage(error));
      else toast.error(errorMessage(error));
    }
    void refreshWork();
  };
  const what = items.length === 1 ? items[0]!.issue.key : plural(items.length, 'issue');
  toast.success(`${what} moved to the trash`, {
    duration: 10_000,
    action: { label: 'Undo', onClick: () => void undo() },
  });
}
