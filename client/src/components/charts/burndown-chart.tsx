import type { BurndownPoint, BurndownReport } from '@worknest/shared';
import { useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import { axis, ChartPanel, cursorLine, grid, SERIES, TooltipCard } from './chart';

const round = (n: number) => Math.round(n * 10) / 10;

/** Work left per day against a straight line to zero. */
export function BurndownChart({ report }: { report: BurndownReport }) {
  const hasPoints = report.points.some((p) => p.scope > 0);
  const [measure, setMeasure] = useState<'points' | 'issues'>(hasPoints ? 'points' : 'issues');
  const data = report[measure];
  const last = data.findLast((p) => p.remaining !== null);
  const unit = measure === 'points' ? 'points' : 'issues';
  return (
    <ChartPanel
      title="Burndown"
      description={last ? `${last.remaining} of ${last.scope} ${unit} left on ${formatDay(last.date)}.` : ''}
      legend={[
        { label: 'Remaining', color: SERIES.main, line: true },
        { label: 'Even pace', color: 'var(--st-backlog)', line: true },
      ]}
      columns={['Day', 'Remaining', 'Even pace', 'In the sprint']}
      rows={data.map((p) => [formatDay(p.date), p.remaining ?? '–', round(p.ideal), p.scope])}
      empty={data.length === 0 && 'The chart starts with the sprint'}
      actions={
        hasPoints && (
          <div role="group" aria-label="Measure" className="flex rounded-md border border-line p-0.5">
            {(['points', 'issues'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={measure === m}
                onClick={() => setMeasure(m)}
                className={cn(
                  'h-5.5 rounded-sm px-2 text-xs text-ink-2',
                  measure === m && 'bg-sunken font-medium text-ink',
                )}
              >
                {m === 'points' ? 'Points' : 'Issues'}
              </button>
            ))}
          </div>
        )
      }
    >
      <ResponsiveContainer width="100%" height={240}>
        <LineChart
          data={data}
          margin={{ top: 8, right: 12, bottom: 0, left: -20 }}
          accessibilityLayer={false}
        >
          <CartesianGrid {...grid} />
          <XAxis dataKey="date" {...axis} tickFormatter={formatDay} minTickGap={24} />
          <YAxis {...axis} axisLine={false} allowDecimals={false} />
          <Tooltip
            cursor={cursorLine}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as BurndownPoint | undefined;
              if (!active || !point) return null;
              return (
                <TooltipCard
                  title={formatDay(point.date)}
                  rows={[
                    ...(point.remaining === null
                      ? []
                      : [{ label: 'Remaining', color: SERIES.main, line: true, value: point.remaining }]),
                    { label: 'Even pace', color: 'var(--st-backlog)', line: true, value: round(point.ideal) },
                  ]}
                />
              );
            }}
          />
          <Line
            dataKey="ideal"
            stroke="var(--st-backlog)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          <Line
            dataKey="remaining"
            stroke={SERIES.main}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartPanel>
  );
}
