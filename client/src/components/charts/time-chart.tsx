import { eachDay, formatDuration, startOfWeek, type TimeReport } from '@worknest/shared';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSession } from '@/features/auth/session';
import { formatDay } from '@/lib/format';
import { axis, ChartPanel, cursorBand, grid, SERIES, TooltipCard } from './chart';

interface Point {
  date: string;
  hours: number;
  minutes: number;
}

/** One bar per day, or per week once days would get too thin to read. */
export function timeSeries(report: TimeReport, from: string, to: string, weekStartsOn: 0 | 1): Point[] {
  const days = eachDay(from, to);
  const weekly = days.length > 31;
  const bucket = (day: string) => (weekly ? startOfWeek(day, weekStartsOn) : day);
  const sums = new Map(days.map((day) => [bucket(day), 0]));
  for (const { date, minutes } of report.byDay)
    sums.set(bucket(date), (sums.get(bucket(date)) ?? 0) + minutes);
  return [...sums].map(([date, minutes]) => ({ date, minutes, hours: Math.round(minutes / 6) / 10 }));
}

export function TimeChart({ report, from, to }: { report: TimeReport; from: string; to: string }) {
  const { weekStartsOn } = useSession().workspace;
  const data = timeSeries(report, from, to, weekStartsOn);
  const weekly = eachDay(from, to).length > 31;
  const name = (day: string) => (weekly ? `Week of ${formatDay(day)}` : formatDay(day));
  return (
    <ChartPanel
      title={weekly ? 'Hours logged per week' : 'Hours logged per day'}
      description={`${formatDuration(report.totalMinutes)} in total.`}
      columns={[weekly ? 'Week of' : 'Day', 'Time']}
      rows={data.map((p) => [formatDay(p.date), formatDuration(p.minutes)])}
      empty={report.totalMinutes === 0 && 'No time was logged in this period'}
      actions={
        report.totalMinutes > 0 && (
          <span className="tnum text-xs text-ink-3">{formatDuration(report.totalMinutes)} in total</span>
        )
      }
    >
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -20 }} accessibilityLayer={false}>
          <CartesianGrid {...grid} />
          <XAxis dataKey="date" tickFormatter={formatDay} minTickGap={24} {...axis} />
          <YAxis {...axis} axisLine={false} allowDecimals={false} />
          <Tooltip
            cursor={cursorBand}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              if (!active || !point) return null;
              return (
                <TooltipCard
                  title={name(point.date)}
                  rows={[{ label: 'Logged', color: SERIES.main, value: formatDuration(point.minutes) }]}
                />
              );
            }}
          />
          <Bar
            dataKey="hours"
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
