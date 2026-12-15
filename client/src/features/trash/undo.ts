import type { RestoredIssue, RestoredMany, TrashItem } from '@worknest/shared';
import { toast } from 'sonner';
import { api, errorMessage } from '@/lib/api';
import { plural } from '@/lib/format';
import { refreshWork } from '@/lib/query';

export const restoreItem = (id: string) => api.post<RestoredIssue>(`/trash/${id}/restore`);

/** Says what was restored, and what could not come back as it was. */
export function reportRestored({ issue, notes }: RestoredIssue) {
  toast.success(`${issue.key} restored`, {
    ...(notes.length ? { description: `${notes.join('. ')}.`, duration: 10_000 } : {}),
  });
}

function reportMany({ restored, skipped }: RestoredMany) {
  const details = [
    ...restored.filter((r) => r.notes.length).map((r) => `${r.issue.key}: ${r.notes.join('. ')}.`),
    ...skipped.map((s) => `${s.key ?? 'One issue'} was not restored: ${s.reason}.`),
  ];
  (skipped.length ? toast.warning : toast.success)(`${plural(restored.length, 'issue')} restored`, {
    ...(details.length ? { description: details.join(' '), duration: 15_000 } : {}),
  });
}

/** Tells that issues were deleted and offers to take it back right away. */
export function offerUndo(items: TrashItem[]) {
  const undo = async () => {
    try {
      if (items.length === 1) reportRestored(await restoreItem(items[0]!.id));
      else reportMany(await api.post<RestoredMany>('/trash/restore', { ids: items.map((i) => i.id) }));
    } catch (error) {
      toast.error(errorMessage(error));
    }
    void refreshWork();
  };
  const what = items.length === 1 ? items[0]!.issue.key : plural(items.length, 'issue');
  toast.success(`${what} moved to the trash`, {
    duration: 10_000,
    action: { label: 'Undo', onClick: () => void undo() },
  });
}
