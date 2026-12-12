import type { IssueStatus, IssueType, Priority } from '@worknest/shared';
import {
  BookOpen,
  Bug,
  CornerDownRight,
  Layers,
  Puzzle,
  SquareCheck,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useConfig } from '@/features/auth/session';
import { cn } from '@/lib/utils';

const STATUS: Record<IssueStatus, { color: string; fill: number }> = {
  BACKLOG: { color: 'var(--st-backlog)', fill: 0 },
  TO_DO: { color: 'var(--st-todo)', fill: 0 },
  IN_PROGRESS: { color: 'var(--st-progress)', fill: 0.35 },
  IN_REVIEW: { color: 'var(--st-review)', fill: 0.6 },
  TESTING: { color: 'var(--st-testing)', fill: 0.8 },
  DONE: { color: 'var(--st-done)', fill: 1 },
};
export const statusColor = (status: IssueStatus) => STATUS[status].color;

/** A ring that fills up as work advances, so a status reads without relying on colour. */
export function StatusGlyph({ status, className }: { status: IssueStatus; className?: string }) {
  const { color, fill } = STATUS[status];
  const around = 2 * Math.PI * 2.5;
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn('size-4 shrink-0', className)} fill="none">
      {fill === 1 ? (
        <>
          <circle cx="8" cy="8" r="7" fill={color} />
          <path
            d="m5 8.2 2.1 2.1L11 6"
            stroke="var(--surface)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            stroke={color}
            strokeWidth="1.5"
            {...(status === 'BACKLOG' ? { strokeDasharray: '2 1.93' } : {})}
          />
          {fill > 0 && (
            <circle
              cx="8"
              cy="8"
              r="2.5"
              stroke={color}
              strokeWidth="5"
              transform="rotate(-90 8 8)"
              strokeDasharray={`${around * fill} ${around}`}
            />
          )}
        </>
      )}
    </svg>
  );
}

const BARS: Record<Priority, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1, NONE: 0 };
export function PriorityGlyph({ priority, className }: { priority: Priority; className?: string }) {
  const level = BARS[priority];
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn('size-4 shrink-0 text-ink-2', className)}>
      {level === 4 ? (
        <>
          <rect x="1" y="1" width="14" height="14" rx="3.5" className="fill-danger" />
          <path d="M8 4.3v4.4M8 11.4v.1" stroke="var(--surface)" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : level === 0 ? (
        <path d="M3 8h2M7 8h2M11 8h2" stroke="currentColor" strokeWidth="1.5" opacity=".6" />
      ) : (
        [0, 1, 2].map((i) => (
          <rect
            key={i}
            x={2 + i * 4.5}
            y={10 - i * 3.5}
            width="3"
            height={4 + i * 3.5}
            rx="1"
            fill="currentColor"
            opacity={i < level ? 1 : 0.25}
          />
        ))
      )}
    </svg>
  );
}

const TYPE_ICONS: Record<IssueType, LucideIcon> = {
  EPIC: Layers,
  STORY: BookOpen,
  TASK: SquareCheck,
  BUG: Bug,
  FEATURE: Puzzle,
  IMPROVEMENT: TrendingUp,
  SUBTASK: CornerDownRight,
};
export function TypeIcon({
  type,
  className,
  label,
}: {
  type: IssueType;
  className?: string;
  label?: boolean;
}) {
  const { typeLabels } = useConfig();
  const Icon = TYPE_ICONS[type];
  return (
    <Icon
      {...(label ? { role: 'img', 'aria-label': typeLabels[type] } : { 'aria-hidden': true })}
      className={cn('size-4 shrink-0', type === 'BUG' ? 'text-danger' : 'text-ink-3', className)}
    />
  );
}

export function StatusLabel({ status, className }: { status: IssueStatus; className?: string }) {
  const { statusLabels } = useConfig();
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <StatusGlyph status={status} /> {statusLabels[status]}
    </span>
  );
}
