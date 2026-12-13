import { canEditWorklog, formatDuration, type WorklogView } from '@worknest/shared';
import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useSession } from '@/features/auth/session';
import { formatDay } from '@/lib/format';
import { useDeleteWorklog } from './api';
import { WorklogDialog } from './worklog-dialog';

/** Edit and delete buttons, for people who may change the entry. */
export function WorklogActions({ entry }: { entry: WorklogView }) {
  const { member } = useSession();
  const remove = useDeleteWorklog();
  const [editing, setEditing] = useState(false);
  if (!canEditWorklog(member, entry)) return null;
  return (
    <span className="inline-flex gap-0.5">
      <Button variant="ghost" size="icon-sm" aria-label="Edit entry" onClick={() => setEditing(true)}>
        <Pencil />
      </Button>
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Delete entry">
            <Trash2 />
          </Button>
        }
        title={`Delete ${formatDuration(entry.minutes)} from ${formatDay(entry.date)}?`}
        description={`The time is removed from ${entry.issueKey} and from all reports.`}
        action="Delete"
        onConfirm={() => remove.mutateAsync(entry.id)}
      />
      {editing && <WorklogDialog entry={entry} onClose={() => setEditing(false)} />}
    </span>
  );
}

export function WorklogList({ entries }: { entries: WorklogView[] }) {
  return (
    <ul>
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex min-h-9 items-center gap-2.5 border-b border-line py-1 text-sm last:border-0"
        >
          <MemberAvatar id={entry.memberId} />
          <span className="min-w-0 flex-1 truncate">
            <MemberName id={entry.memberId} />
            {entry.note && <span className="text-ink-2"> · {entry.note}</span>}
          </span>
          <span className="tnum text-ink-3">{formatDay(entry.date)}</span>
          <span className="tnum w-16 text-right font-medium">{formatDuration(entry.minutes)}</span>
          <span className="flex w-14 justify-end">
            <WorklogActions entry={entry} />
          </span>
        </li>
      ))}
    </ul>
  );
}
