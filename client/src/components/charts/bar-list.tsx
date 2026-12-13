import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';
import { SERIES } from './chart';

export interface BarRow {
  key: string;
  label: ReactNode;
  value: number;
  /** What to print instead of the bare number. */
  shown?: ReactNode;
  color?: string;
  to?: string;
}

/** Compares a handful of amounts. Every row carries its own name and number, so it needs no legend. */
export function BarList({
  rows,
  labelClassName = 'w-28',
  valueClassName = 'w-8',
  className,
}: {
  rows: BarRow[];
  labelClassName?: string;
  valueClassName?: string;
  className?: string;
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={cn('px-4 py-2', className)}>
      {rows.map(({ key, label, value, shown = value, color = SERIES.main, to }) => {
        const content = (
          <>
            <span className={cn('flex shrink-0 items-center gap-2 truncate text-ink-2', labelClassName)}>
              {label}
            </span>
            <span className="flex-1" aria-hidden>
              <span
                className="block h-2 rounded-r-sm"
                style={{ width: `${(value / max) * 100}%`, minWidth: value ? 3 : 0, background: color }}
              />
            </span>
            <span className={cn('tnum shrink-0 text-right', valueClassName, !value && 'text-ink-3')}>
              {shown}
            </span>
          </>
        );
        const line = 'flex h-8 items-center gap-3 text-sm';
        return (
          <li key={key}>
            {to ? (
              <Link to={to} className={cn(line, '-mx-2 rounded-md px-2 hover:bg-sunken')}>
                {content}
              </Link>
            ) : (
              <div className={line}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
