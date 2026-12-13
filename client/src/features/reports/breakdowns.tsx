import { ISSUE_STATUSES, type CountBy, type IssueStatus, type Priority } from '@worknest/shared';
import { BarList } from '@/components/charts/bar-list';
import { PriorityGlyph, StatusGlyph, statusColor } from '@/components/common/glyphs';
import { useConfig } from '@/features/auth/session';

export function StatusBreakdown({ counts }: { counts: CountBy<IssueStatus>[] }) {
  const { statusLabels } = useConfig();
  return (
    <BarList
      rows={counts.map(({ key, count }) => ({
        key,
        value: count,
        color: statusColor(key),
        label: (
          <>
            <StatusGlyph status={key} /> <span className="truncate">{statusLabels[key]}</span>
          </>
        ),
      }))}
    />
  );
}

export function PriorityBreakdown({ counts }: { counts: CountBy<Priority>[] }) {
  const { priorityLabels } = useConfig();
  return (
    <BarList
      rows={counts.map(({ key, count }) => ({
        key,
        value: count,
        label: (
          <>
            <PriorityGlyph priority={key} /> <span className="truncate">{priorityLabels[key]}</span>
          </>
        ),
      }))}
    />
  );
}

/** Part of a whole by status, in the order work moves. Used where the numbers are printed next to it. */
export function StatusStrip({ byStatus }: { byStatus: Record<IssueStatus, number> }) {
  const { statusLabels } = useConfig();
  const parts = ISSUE_STATUSES.filter((s) => byStatus[s] > 0);
  return (
    <span
      role="img"
      aria-label={parts.map((s) => `${statusLabels[s]}: ${byStatus[s]}`).join(', ') || 'No issues'}
      className="flex h-2 gap-0.5 overflow-hidden rounded-sm"
    >
      {parts.map((s) => (
        <span
          key={s}
          title={`${statusLabels[s]}: ${byStatus[s]}`}
          style={{ flexGrow: byStatus[s], background: statusColor(s) }}
        />
      ))}
    </span>
  );
}
