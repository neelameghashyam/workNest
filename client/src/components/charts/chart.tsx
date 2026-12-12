import { ChartLine, Table2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { EmptyState, Panel } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { cn } from '@/lib/utils';

export const SERIES = { main: 'var(--series-1)', second: 'var(--series-2)', muted: 'var(--series-muted)' };

/** Axis and grid settings shared by every chart: quiet lines, readable labels, no decoration. */
export const axis = {
  tick: { fill: 'var(--ink-3)', fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: 'var(--line-strong)' },
} as const;
export const grid = { stroke: 'var(--line)', vertical: false } as const;
export const cursorLine = { stroke: 'var(--line-strong)', strokeWidth: 1 };
export const cursorBand = { fill: 'var(--sunken)' };

export interface LegendItem {
  label: string;
  color: string;
  line?: boolean;
}

interface TooltipRow extends LegendItem {
  value: ReactNode;
}
export function TooltipCard({ title, rows }: { title: string; rows: TooltipRow[] }) {
  return (
    <div className="min-w-36 rounded-md border border-line bg-raised px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 text-ink-3">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center gap-2 py-0.5">
          <Swatch {...row} />
          <span className="text-ink-2">{row.label}</span>
          <span className="tnum ml-auto pl-3 font-medium text-ink">{row.value}</span>
        </p>
      ))}
    </div>
  );
}

const Swatch = ({ color, line }: LegendItem) => (
  <span
    aria-hidden
    className={cn('shrink-0 rounded-[2px]', line ? 'h-0.5 w-3' : 'size-2.5')}
    style={{ background: color }}
  />
);

/** A chart with its title, legend and the same numbers as a table. */
export function ChartPanel({
  title,
  description,
  legend = [],
  actions,
  columns,
  rows,
  empty,
  className,
  children,
}: {
  title: string;
  /** What the chart says, for people who cannot see it. */
  description: string;
  legend?: LegendItem[];
  actions?: ReactNode;
  columns: string[];
  rows: (string | number)[][];
  /** Shown instead of the chart when there is nothing to plot. */
  empty?: string | false;
  className?: string;
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Panel
      title={title}
      {...(className ? { className } : {})}
      actions={
        <div className="flex items-center gap-2">
          {actions}
          {!empty && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={asTable ? `Show ${title} as a chart` : `Show ${title} as a table`}
              onClick={() => setAsTable(!asTable)}
            >
              {asTable ? <ChartLine /> : <Table2 />}
            </Button>
          )}
        </div>
      }
    >
      {empty ? (
        <EmptyState compact title={empty} />
      ) : asTable ? (
        <div className="max-h-80 overflow-auto">
          <Table>
            <thead>
              <tr>
                {columns.map((column, i) => (
                  <Th key={column} className={cn(i > 0 && 'text-right')}>
                    {column}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <Tr key={i}>
                  {row.map((cell, j) => (
                    <Td key={j} className={cn('h-8', j > 0 && 'tnum text-right')}>
                      {cell}
                    </Td>
                  ))}
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : (
        <figure aria-label={`${title}. ${description}`} className="px-4 pt-3 pb-3">
          {legend.length > 1 && (
            <figcaption className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
              {legend.map((item) => (
                <span key={item.label} className="flex items-center gap-1.5">
                  <Swatch {...item} /> {item.label}
                </span>
              ))}
            </figcaption>
          )}
          {children}
        </figure>
      )}
    </Panel>
  );
}
