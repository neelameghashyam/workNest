import type { VelocityPoint } from '@worknest/shared';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axis, ChartPanel, cursorBand, grid, SERIES, TooltipCard } from './chart';

/** Planned against finished work for the latest completed sprints. */
export function VelocityChart({ data }: { data: VelocityPoint[] }) {
  const inPoints = data.some((p) => p.committedPoints > 0 || p.completedPoints > 0);
  const [planned, finished] = inPoints
    ? (['committedPoints', 'completedPoints'] as const)
    : (['committedIssues', 'completedIssues'] as const);
  const unit = inPoints ? 'points' : 'issues';
  const average = data.length
    ? Math.round((data.reduce((sum, p) => sum + p[finished], 0) / data.length) * 10) / 10
    : 0;
  return (
    <ChartPanel
      title="Velocity"
      description={`On average ${average} ${unit} finished per sprint.`}
      legend={[
        { label: 'Planned', color: SERIES.muted },
        { label: 'Finished', color: SERIES.main },
      ]}
      actions={
        data.length > 0 && (
          <span className="tnum text-xs text-ink-3">
            {average} {unit} per sprint on average
          </span>
        )
      }
      columns={['Sprint', 'Planned', 'Finished']}
      rows={data.map((p) => [p.name, p[planned], p[finished]])}
      empty={data.length === 0 && 'Shows up after the first completed sprint'}
    >
      <ResponsiveContainer width="100%" height={220}>
        <BarChart
          data={data}
          margin={{ top: 8, right: 4, bottom: 0, left: -20 }}
          barGap={2}
          accessibilityLayer={false}
        >
          <CartesianGrid {...grid} />
          <XAxis dataKey="name" {...axis} />
          <YAxis {...axis} axisLine={false} allowDecimals={false} />
          <Tooltip
            cursor={cursorBand}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as VelocityPoint | undefined;
              if (!active || !point) return null;
              return (
                <TooltipCard
                  title={point.name}
                  rows={[
                    { label: 'Planned', color: SERIES.muted, value: point[planned] },
                    { label: 'Finished', color: SERIES.main, value: point[finished] },
                  ]}
                />
              );
            }}
          />
          <Bar
            dataKey={planned}
            fill={SERIES.muted}
            maxBarSize={22}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
          <Bar
            dataKey={finished}
            fill={SERIES.main}
            maxBarSize={22}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </ChartPanel>
  );
}
