import { addDays, eachDay, startOfWeek, type CalendarItem } from '@worknest/shared';
import { addMonths, endOfMonth, format, startOfMonth } from 'date-fns';
import { ChevronLeft, ChevronRight, Flag, Plus } from 'lucide-react';
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { useToday } from '@/components/common/due-date';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/menu';
import { EmptyState, ErrorState, Panel } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { useOpenCreateIssue } from '@/features/issues/create-issue';
import { IssueLink } from '@/features/issues/issue-link';
import { useProjects } from '@/features/projects/api';
import { ProjectFilter, useProjectFilter } from '@/features/projects/project-filter';
import { useCalendar } from '@/features/reports/api';
import { parseDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import { layoutSpans } from './layout';

type View = 'month' | 'week';
const iso = (date: Date) => format(date, 'yyyy-MM-dd');
const longDay = (day: string) => format(parseDay(day), 'EEEE d MMMM');

function Entry({ item }: { item: CalendarItem }) {
  const className = cn(
    'flex h-5.5 items-center gap-1.5 rounded-sm px-1.5 text-xs hover:bg-line',
    item.overdue ? 'bg-danger-soft text-danger' : 'bg-sunken text-ink',
    item.done && 'text-ink-3 line-through',
  );
  if (item.issueKey)
    return (
      <IssueLink issueKey={item.issueKey} className={className} title={`${item.issueKey} ${item.title}`}>
        {item.overdue && <span className="sr-only">Overdue: </span>}
        <span className="truncate">{item.title}</span>
      </IssueLink>
    );
  return (
    <Link to={item.link} className={className} title={item.title}>
      <Flag className="size-3 shrink-0" aria-hidden />
      <span className="truncate">{item.title}</span>
    </Link>
  );
}

const LANE = 24;
const HEAD = 30;

function Week({
  days,
  items,
  month,
  limit,
}: {
  days: string[];
  items: CalendarItem[];
  month: string | null;
  limit: number;
}) {
  const today = useToday();
  const createIssue = useOpenCreateIssue();
  const spans = layoutSpans(items, days);
  const lanes = Math.max(0, ...spans.map((s) => s.lane + 1));
  return (
    <div className="relative grid flex-1 grid-cols-7 border-b border-line last:border-b-0">
      {days.map((day) => {
        const own = items.filter((i) => i.kind !== 'SPRINT' && i.date === day);
        // One hidden entry is never worth a "1 more" line of the same height.
        const shown = own.length > limit ? own.slice(0, limit - 1) : own;
        return (
          <section
            key={day}
            aria-label={longDay(day)}
            className={cn(
              'group/day min-h-28 min-w-0 short:min-h-20 border-l border-line px-1 pb-1.5 first:border-l-0',
              month && !day.startsWith(month) && 'bg-canvas',
            )}
          >
            <div className="flex items-center justify-between" style={{ height: HEAD }}>
              <span
                aria-current={day === today ? 'date' : undefined}
                className={cn(
                  'tnum flex h-5.5 min-w-5.5 items-center justify-center rounded-sm px-1 text-xs',
                  month && !day.startsWith(month) ? 'text-ink-3' : 'text-ink-2',
                  day === today && 'bg-accent font-medium text-on-accent',
                )}
              >
                {Number(day.slice(8))}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                className="opacity-0 group-hover/day:opacity-100 focus-visible:opacity-100"
                aria-label={`New issue due ${longDay(day)}`}
                onClick={() => createIssue({ dueDate: day })}
              >
                <Plus />
              </Button>
            </div>
            <div style={{ height: lanes * LANE }} aria-hidden />
            <ul className="flex flex-col gap-0.5">
              {shown.map((item) => (
                <li key={item.id}>
                  <Entry item={item} />
                </li>
              ))}
            </ul>
            {shown.length < own.length && (
              <Popover>
                <PopoverTrigger className="mt-0.5 rounded-sm px-1.5 text-xs text-ink-2 hover:bg-sunken hover:text-ink">
                  {own.length - shown.length} more
                </PopoverTrigger>
                <PopoverContent aria-label={longDay(day)} className="w-64">
                  <p className="mb-2 text-sm font-medium">{longDay(day)}</p>
                  <ul className="flex flex-col gap-0.5">
                    {own.map((item) => (
                      <li key={item.id}>
                        <Entry item={item} />
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
            )}
          </section>
        );
      })}
      {spans.map(({ item, lane, start, length, opens, closes }) => (
        <Link
          key={item.id}
          to={item.link}
          title={item.title}
          className={cn(
            'absolute flex h-5 items-center border border-accent/40 bg-accent-soft px-1.5 text-xs text-accent-ink hover:border-accent',
            opens ? 'rounded-l-sm' : 'border-l-0',
            closes ? 'rounded-r-sm' : 'border-r-0',
            item.done && 'border-line-strong bg-sunken text-ink-3',
          )}
          style={{
            top: HEAD + lane * LANE,
            left: `calc(${(start / 7) * 100}% + ${opens ? 4 : 0}px)`,
            width: `calc(${(length / 7) * 100}% - ${(opens ? 4 : 0) + (closes ? 4 : 0)}px)`,
          }}
        >
          <span className="truncate">{item.title}</span>
        </Link>
      ))}
    </div>
  );
}

/** Small screens get a list, because seven columns leave no room to read anything. */
function Agenda({ days, items }: { days: string[]; items: CalendarItem[] }) {
  const today = useToday();
  const filled = days
    .map((day) => ({
      day,
      items: items.filter(
        (i) => i.date === day || (i.kind === 'SPRINT' && i.date < days[0]! && day === days[0]),
      ),
    }))
    .filter((d) => d.items.length > 0);
  if (!filled.length) return <EmptyState compact title="Nothing is planned in this period" />;
  return (
    <ul>
      {filled.map(({ day, items: own }) => (
        <li key={day} className="flex gap-3 border-b border-line px-4 py-2.5 last:border-0">
          <span
            className={cn('w-16 shrink-0 text-sm text-ink-2', day === today && 'font-medium text-accent-ink')}
          >
            {format(parseDay(day), 'EEE d')}
          </span>
          <ul className="flex min-w-0 flex-1 flex-col gap-1">
            {own.map((item) => (
              <li key={item.id}>
                <Entry
                  item={
                    item.kind === 'SPRINT'
                      ? { ...item, title: `${item.title}, until ${format(parseDay(item.endDate!), 'd MMM')}` }
                      : item
                  }
                />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

export function Component() {
  const { weekStartsOn } = useSession().workspace;
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const filter = useProjectFilter();
  const view: View = params.get('view') === 'week' ? 'week' : 'month';
  const asked = params.get('date');
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? asked : today;
  const update = (changes: Record<string, string | null>) =>
    setParams(
      (current) => {
        for (const [name, value] of Object.entries(changes))
          if (value) current.set(name, value);
          else current.delete(name);
        return current;
      },
      { replace: true },
    );

  const days = useMemo(() => {
    if (view === 'week') {
      const first = startOfWeek(date, weekStartsOn);
      return eachDay(first, addDays(first, 6));
    }
    const first = startOfWeek(iso(startOfMonth(parseDay(date))), weekStartsOn);
    const last = addDays(startOfWeek(iso(endOfMonth(parseDay(date))), weekStartsOn), 6);
    return eachDay(first, last);
  }, [view, date, weekStartsOn]);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));
  const { data: projects = [] } = useProjects();
  const {
    data = [],
    error,
    refetch,
  } = useCalendar({
    from: days[0]!,
    to: days.at(-1)!,
    projectId: filter.projectId,
  });

  // Sprints of different projects often share a name.
  const items = filter.project
    ? data
    : data.map((item) => {
        const key = item.kind === 'SPRINT' && projects.find((p) => p.id === item.projectId)?.key;
        return key ? { ...item, title: `${key} ${item.title}` } : item;
      });

  const move = (by: 1 | -1) =>
    update({
      date: view === 'week' ? addDays(date, by * 7) : iso(addMonths(startOfMonth(parseDay(date)), by)),
    });
  const first = parseDay(days[0]!);
  const last = parseDay(days.at(-1)!);
  const label =
    view === 'month'
      ? format(parseDay(date), 'MMMM yyyy')
      : `${format(first, first.getMonth() === last.getMonth() ? 'd' : 'd MMM')} – ${format(last, 'd MMM yyyy')}`;
  return (
    <Page
      title="Calendar"
      width="full"
      heading={
        <div className="flex items-center gap-1">
          <h1 className="mr-3 min-w-44 text-xl">
            <span className="sr-only">Calendar, </span>
            <span aria-live="polite">{label}</span>
          </h1>
          <Button
            variant="ghost"
            size="icon"
            aria-label={view === 'week' ? 'Previous week' : 'Previous month'}
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={view === 'week' ? 'Next week' : 'Next month'}
            onClick={() => move(1)}
          >
            <ChevronRight />
          </Button>
          <Button size="sm" className="ml-1" onClick={() => update({ date: null })}>
            Today
          </Button>
        </div>
      }
      actions={
        <>
          <ProjectFilter filter={filter} />
          <Segmented
            label="Calendar view"
            value={view}
            onChange={(next: View) => update({ view: next === 'month' ? null : next })}
            options={[
              { value: 'month', label: 'Month' },
              { value: 'week', label: 'Week' },
            ]}
          />
        </>
      }
    >
      {error ? (
        <Panel>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Panel>
      ) : (
        <>
          <div className="hidden shrink-0 grow flex-col overflow-hidden rounded-md border border-line bg-surface md:flex">
            <div aria-hidden className="grid grid-cols-7 border-b border-line">
              {days.slice(0, 7).map((day) => (
                <span
                  key={day}
                  className="border-l border-line px-2 py-1.5 text-xs text-ink-3 first:border-l-0"
                >
                  {format(parseDay(day), 'EEE')}
                </span>
              ))}
            </div>
            {weeks.map((week) => (
              <Week
                key={week[0]}
                days={week}
                items={items}
                month={view === 'month' ? date.slice(0, 7) : null}
                limit={view === 'month' ? 3 : 100}
              />
            ))}
          </div>
          <Panel className="md:hidden">
            <Agenda days={days} items={items} />
          </Panel>
        </>
      )}
    </Page>
  );
}
