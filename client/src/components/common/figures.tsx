import { Link } from 'react-router';
import { cn } from '@/lib/utils';

export interface Figure {
  label: string;
  value: string | number;
  tone?: 'danger' | undefined;
  /** Where the number comes from. */
  to?: string;
}

/** Key numbers in one quiet row. They support the page rather than compete with it. */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <dl className="flex flex-wrap gap-y-3 overflow-hidden rounded-md border border-line bg-surface py-3">
      {items.map(({ label, value, tone, to }) => (
        <div key={label} className="-ml-px min-w-32 flex-1 border-l border-line px-4">
          <dt className="text-xs text-ink-3">{label}</dt>
          <dd className={cn('tnum mt-0.5 text-lg font-medium', tone === 'danger' && 'text-danger')}>
            {to ? (
              <Link to={to} className="hover:underline">
                {value}
              </Link>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
