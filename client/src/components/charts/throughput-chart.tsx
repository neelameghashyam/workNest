import type { ReportsBundle } from '@worknest/shared';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDay } from '@/lib/format';
import { axis, ChartPanel, cursorLine, grid, SERIES, TooltipCard } from './chart';

type Week = ReportsBundle['throughput'][number];

/** Whether the team finishes work as fast as it arrives. */
export function ThroughputChart({ data }: { data: Week[] }) {
  const created = data.reduce((sum, w) => sum + w.created, 0);
  const completed = data.reduce((sum, w) => sum + w.completed, 0);
  return (
    <ChartPanel
      title="Created and completed per week"
      description={`${created} issues created and ${completed} completed in this period.`}
      legend={[
        { label: 'Created', color: SERIES.second, line: true },
        { label: 'Completed', color: SERIES.main, line: true },
      ]}
      columns={['Week of', 'Created', 'Completed']}
      rows={data.map((w) => [formatDay(w.weekStart), w.created, w.completed])}
      empty={created + completed === 0 && 'No issues were created or completed in this period'}
    >
      <ResponsiveContainer width="100%" height={240}>
        <LineChart
          data={data}
          margin={{ top: 8, right: 12, bottom: 0, left: -20 }}
          accessibilityLayer={false}
        >
          <CartesianGrid {...grid} />
          <XAxis dataKey="weekStart" tickFormatter={formatDay} minTickGap={24} {...axis} />
          <YAxis {...axis} axisLine={false} allowDecimals={false} />
          <Tooltip
            cursor={cursorLine}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const week = payload?.[0]?.payload as Week | undefined;
              if (!active || !week) return null;
              return (
                <TooltipCard
                  title={`Week of ${formatDay(week.weekStart)}`}
                  rows={[
                    { label: 'Created', color: SERIES.second, line: true, value: week.created },
                    { label: 'Completed', color: SERIES.main, line: true, value: week.completed },
                  ]}
                />
              );
            }}
          />
          {(['created', 'completed'] as const).map((key) => (
            <Line
              key={key}
              dataKey={key}
              stroke={key === 'created' ? SERIES.second : SERIES.main}
              strokeWidth={2}
              dot={data.length < 3}
              activeDot={{ r: 4, stroke: 'var(--surface)', strokeWidth: 2 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </ChartPanel>
  );
}
