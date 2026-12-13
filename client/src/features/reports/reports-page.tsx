import { addDays, formatDuration, ISSUE_STATUSES, type CsvReport } from '@worknest/shared';
import { Download } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { BarList } from '@/components/charts/bar-list';
import { ThroughputChart } from '@/components/charts/throughput-chart';
import { TimeChart } from '@/components/charts/time-chart';
import { VelocityChart } from '@/components/charts/velocity-chart';
import { useToday } from '@/components/common/due-date';
import { Figures } from '@/components/common/figures';
import { StatusGlyph } from '@/components/common/glyphs';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { Select } from '@/components/ui/select';
import { EmptyState, ErrorState, Panel, Progress, Skeleton } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useConfig } from '@/features/auth/session';
import { IssueLines } from '@/features/issues/issue-lines';
import { useProjects } from '@/features/projects/api';
import { ProjectFilter, useProjectFilter } from '@/features/projects/project-filter';
import { formatDay, percent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { csvHref, PERIODS, periodRange, useReports, type Range } from './api';
import { PriorityBreakdown, StatusBreakdown, StatusStrip } from './breakdowns';

const EXPORTS: { report: CsvReport; label: string }[] = [
  { report: 'issues', label: 'Issues' },
  { report: 'projects', label: 'Project progress' },
  { report: 'workload', label: 'Workload' },
  { report: 'overdue', label: 'Overdue issues' },
  { report: 'velocity', label: 'Sprint velocity' },
  { report: 'time', label: 'Time entries' },
];
const isDay = (text: string | null): text is string =>
  text !== null && /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text));

/** The period in the address: a number of days, or two dates. */
function usePeriod() {
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const from = params.get('from');
  const to = params.get('to');
  const custom = isDay(from) && isDay(to) && from <= to;
  const days = PERIODS.find((p) => p.value === params.get('days'))?.value ?? '56';
  const range = custom ? { from, to } : periodRange(days, today);
  const set = (changes: Record<string, string | null>) =>
    setParams(
      (current) => {
        for (const [name, value] of Object.entries(changes))
          if (value) current.set(name, value);
          else current.delete(name);
        return current;
      },
      { replace: true },
    );
  return { range, value: custom ? ('custom' as const) : days, set };
}

function ExportMenu({ range }: { range: Range }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button>
          <Download /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>Download as CSV</DropdownMenuLabel>
        {EXPORTS.map(({ report, label }) => (
          <DropdownMenuItem key={report} asChild>
            <a href={csvHref(report, range)} download>
              {label}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Report({ range }: { range: Range }) {
  const { data, error, refetch, isPlaceholderData } = useReports(range);
  const { statusLabels } = useConfig();
  const { data: projects = [] } = useProjects();
  if (error)
    return (
      <Panel>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Panel>
    );
  if (!data)
    return (
      <div role="status" aria-label="Loading reports" className="flex flex-col gap-5">
        <Skeleton className="h-16" />
        <Skeleton className="h-72" />
      </div>
    );
  const { completion, time } = data;
  const projectName = (id: string) => projects.find((p) => p.id === id)?.name ?? 'Deleted project';
  const people = data.byAssignee.filter((row) => row.memberId !== null || row.open > 0);
  return (
    <div className={cn('flex flex-col gap-5 transition-opacity', isPlaceholderData && 'opacity-60')}>
      <Figures
        items={[
          { label: 'Created', value: completion.created },
          { label: 'Completed', value: completion.completed },
          {
            label: 'Days to complete, on average',
            value: completion.averageCycleDays ?? '–',
          },
          { label: 'Done of all issues', value: `${Math.round(completion.rate * 100)}%` },
          {
            label: 'Overdue now',
            value: data.overdue.length,
            tone: data.overdue.length ? 'danger' : undefined,
          },
        ]}
      />
      <ThroughputChart data={data.throughput} />
      <Panel title="Project progress">
        {data.projects.length === 0 ? (
          <EmptyState compact title="No projects to report on" />
        ) : (
          <Table className="min-w-170">
            <thead>
              <tr>
                <Th>Project</Th>
                <Th className="w-64">Issues done</Th>
                <Th className="text-right">Overdue</Th>
                <Th className="text-right">Estimated</Th>
                <Th className="text-right">Logged</Th>
              </tr>
            </thead>
            <tbody>
              {data.projects.map((row) => (
                <Tr key={row.projectId}>
                  <Td>
                    <Link
                      to={`/projects/${projects.find((p) => p.id === row.projectId)?.key ?? ''}`}
                      className="font-medium hover:underline"
                    >
                      {projectName(row.projectId)}
                    </Link>
                  </Td>
                  <Td>
                    <span className="flex items-center gap-3">
                      <Progress
                        value={row.done}
                        max={row.total}
                        label={`${projectName(row.projectId)} done`}
                        className="flex-1"
                      />
                      <span className="tnum w-24 text-right text-xs text-ink-2">
                        {row.done}/{row.total} ({percent(row.done, row.total)}%)
                      </span>
                    </span>
                  </Td>
                  <Td className={cn('tnum text-right', row.overdue ? 'text-danger' : 'text-ink-3')}>
                    {row.overdue}
                  </Td>
                  <Td className="tnum text-right">{formatDuration(row.estimateMinutes)}</Td>
                  <Td className="tnum text-right">{formatDuration(row.loggedMinutes)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Panel>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Issues by status">
          <StatusBreakdown counts={data.byStatus} />
        </Panel>
        <Panel title="Open issues by priority">
          <PriorityBreakdown counts={data.byPriority} />
        </Panel>
      </div>
      <Panel title="Workload">
        <Table className="min-w-200">
          <thead>
            <tr>
              <Th>Person</Th>
              <Th className="w-52">
                <span className="sr-only">Share by status</span>
              </Th>
              {ISSUE_STATUSES.map((status) => (
                <Th key={status} className="text-right">
                  <span className="inline-flex items-center gap-1">
                    <StatusGlyph status={status} className="size-3" /> {statusLabels[status]}
                  </span>
                </Th>
              ))}
              <Th className="text-right">Open estimate</Th>
            </tr>
          </thead>
          <tbody>
            {people.map((row) => (
              <Tr key={row.memberId ?? 'none'}>
                <Td>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    <MemberAvatar id={row.memberId} tip={false} /> <MemberName id={row.memberId} />
                  </span>
                </Td>
                <Td>
                  <StatusStrip byStatus={row.byStatus} />
                </Td>
                {ISSUE_STATUSES.map((status) => (
                  <Td key={status} className={cn('tnum text-right', !row.byStatus[status] && 'text-ink-3')}>
                    {row.byStatus[status]}
                  </Td>
                ))}
                <Td className="tnum text-right">{formatDuration(row.estimateMinutes)}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </Panel>
      <VelocityChart data={data.velocity} />
      <TimeChart report={time} from={data.from} to={data.to} />
      {time.totalMinutes > 0 && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Panel title="Time per person">
            <BarList
              labelClassName="w-36"
              valueClassName="w-18"
              rows={time.byMember.map(({ memberId, minutes }) => ({
                key: memberId,
                value: minutes,
                shown: formatDuration(minutes),
                label: (
                  <>
                    <MemberAvatar id={memberId} tip={false} />
                    <span className="truncate">
                      <MemberName id={memberId} />
                    </span>
                  </>
                ),
              }))}
            />
          </Panel>
          <Panel title="Time per project">
            <BarList
              labelClassName="w-36"
              valueClassName="w-18"
              rows={time.byProject.map(({ projectId, minutes }) => ({
                key: projectId,
                value: minutes,
                shown: formatDuration(minutes),
                label: <span className="truncate">{projectName(projectId)}</span>,
              }))}
            />
          </Panel>
        </div>
      )}
      <Panel title="Overdue issues">
        {data.overdue.length ? (
          <IssueLines issues={data.overdue} assignee />
        ) : (
          <EmptyState compact title="Nothing is overdue" />
        )}
      </Panel>
    </div>
  );
}

export function Component() {
  const { range, value, set } = usePeriod();
  const today = useToday();
  const filter = useProjectFilter();
  const full = { ...range, projectId: filter.projectId };
  return (
    <Page
      title="Reports"
      description={`${formatDay(range.from)} to ${formatDay(range.to)}`}
      actions={
        <>
          <ProjectFilter filter={filter} />
          <Select
            aria-label="Period"
            className="w-40"
            value={value}
            onChange={(next) =>
              set(
                next === 'custom'
                  ? { days: null, from: range.from, to: range.to }
                  : { days: next === '56' ? null : next, from: null, to: null },
              )
            }
            options={[...PERIODS, { value: 'custom', label: 'Custom period' }]}
          />
          {value === 'custom' && (
            <>
              <DatePicker
                aria-label="From"
                className="w-32"
                required
                value={range.from}
                onChange={(from) =>
                  from &&
                  set({
                    from,
                    to:
                      range.to < from ? from : range.to > addDays(from, 365) ? addDays(from, 365) : range.to,
                  })
                }
              />
              <DatePicker
                aria-label="To"
                className="w-32"
                required
                min={range.from}
                value={range.to}
                onChange={(to) =>
                  to && set({ to, from: range.from < addDays(to, -365) ? addDays(to, -365) : range.from })
                }
              />
            </>
          )}
          <ExportMenu range={full} />
        </>
      }
    >
      <Report key={today} range={full} />
    </Page>
  );
}
