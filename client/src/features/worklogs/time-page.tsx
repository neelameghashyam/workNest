import { addDays, eachDay, formatDuration, startOfWeek, type WorklogView } from '@worknest/shared';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { BarList } from '@/components/charts/bar-list';
import { useToday } from '@/components/common/due-date';
import { Figures } from '@/components/common/figures';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useSession } from '@/features/auth/session';
import { IssueLink } from '@/features/issues/issue-link';
import { useProjects } from '@/features/projects/api';
import { ProjectFilter, useProjectFilter } from '@/features/projects/project-filter';
import { useMembers } from '@/features/team/api';
import { formatDay, parseDay, percent } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useWorklogs } from './api';
import { buildTimesheet } from './timesheet';
import { WorklogActions } from './worklog-list';
import { WorklogDialog } from './worklog-dialog';

type Draft = { issue?: { id: string; key: string }; date?: string };

function Timesheet({
  entries,
  days,
  everyone,
  onLog,
}: {
  entries: WorklogView[];
  days: string[];
  everyone: boolean;
  /** Missing while looking at somebody else's week. */
  onLog: ((draft: Draft) => void) | undefined;
}) {
  const today = useToday();
  const rows = buildTimesheet(entries, days, everyone ? 'memberId' : 'issueId');
  const perDay = days.map((_, i) => rows.reduce((sum, r) => sum + r.minutes[i]!, 0));
  return (
    <Table className="min-w-190 table-fixed">
      <thead>
        <tr>
          <Th>{everyone ? 'Person' : 'Issue'}</Th>
          {days.map((day) => (
            <Th key={day} className={cn('w-18 px-2 text-right', day === today && 'text-accent-ink')}>
              {format(parseDay(day), 'EEE d')}
            </Th>
          ))}
          <Th className="w-22 text-right">Total</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ key, sample, minutes, total }) => (
          <Tr key={key}>
            <Td>
              {everyone ? (
                <span className="flex items-center gap-2">
                  <MemberAvatar id={sample.memberId} tip={false} /> <MemberName id={sample.memberId} />
                </span>
              ) : (
                <IssueLink issueKey={sample.issueKey} className="flex items-baseline gap-2 hover:underline">
                  <span className="shrink-0 font-mono text-xs text-ink-3">{sample.issueKey}</span>
                  <span className="truncate">{sample.issueTitle}</span>
                </IssueLink>
              )}
            </Td>
            {minutes.map((value, i) => {
              const day = days[i]!;
              const shown = value ? formatDuration(value) : '–';
              return (
                <Td key={day} className={cn('tnum px-1 text-right', !value && 'text-ink-3')}>
                  {onLog && !everyone && day <= today ? (
                    <button
                      type="button"
                      aria-label={`${sample.issueKey}, ${formatDay(day)}: ${value ? shown : 'nothing logged'}. Log time`}
                      className="w-full rounded-sm px-1 py-1 text-right hover:bg-line"
                      onClick={() =>
                        onLog({ issue: { id: sample.issueId, key: sample.issueKey }, date: day })
                      }
                    >
                      {shown}
                    </button>
                  ) : (
                    <span className="px-1">{shown}</span>
                  )}
                </Td>
              );
            })}
            <Td className="tnum text-right font-medium">{formatDuration(total)}</Td>
          </Tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="bg-sunken/60">
          <th scope="row" className="h-9 px-3 text-left text-sm font-medium">
            Total
          </th>
          {perDay.map((value, i) => (
            <td key={days[i]} className={cn('tnum px-2 text-right text-sm', !value && 'text-ink-3')}>
              {value ? formatDuration(value) : '–'}
            </td>
          ))}
          <td className="tnum px-3 text-right text-sm font-medium">
            {formatDuration(perDay.reduce((a, b) => a + b, 0))}
          </td>
        </tr>
      </tfoot>
    </Table>
  );
}

function Entries({ entries, everyone }: { entries: WorklogView[]; everyone: boolean }) {
  return (
    <Table className="min-w-150">
      <thead>
        <tr>
          <Th className="w-24">Date</Th>
          {everyone && <Th className="w-40">Person</Th>}
          <Th>Issue and note</Th>
          <Th className="w-20 text-right">Time</Th>
          <Th className="w-20">
            <span className="sr-only">Actions</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <Tr key={entry.id}>
            <Td className="tnum whitespace-nowrap text-ink-2">{formatDay(entry.date)}</Td>
            {everyone && (
              <Td>
                <span className="flex items-center gap-2 whitespace-nowrap">
                  <MemberAvatar id={entry.memberId} tip={false} /> <MemberName id={entry.memberId} />
                </span>
              </Td>
            )}
            <Td className="max-w-0">
              <span className="flex min-w-0 items-baseline gap-2">
                <IssueLink
                  issueKey={entry.issueKey}
                  className="shrink-0 font-mono text-xs text-ink-2 hover:underline"
                >
                  {entry.issueKey}
                </IssueLink>
                <span className="truncate">
                  {entry.note || <span className="text-ink-3">{entry.issueTitle}</span>}
                </span>
              </span>
            </Td>
            <Td className="tnum text-right font-medium">{formatDuration(entry.minutes)}</Td>
            <Td className="text-right">
              <WorklogActions entry={entry} />
            </Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

export function Component() {
  const { member: me, workspace } = useSession();
  const { data: members = [] } = useMembers();
  const { data: projects = [] } = useProjects();
  const today = useToday();
  const filter = useProjectFilter();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<Draft | null>(null);

  const thisWeek = startOfWeek(today, workspace.weekStartsOn);
  const asked = params.get('week');
  const week =
    asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked))
      ? startOfWeek(asked, workspace.weekStartsOn)
      : thisWeek;
  const days = eachDay(week, addDays(week, 6));
  const who = params.get('who') ?? me.id;
  const everyone = who === 'all';
  const set = (name: string, value: string | null) =>
    setParams(
      (current) => {
        if (value) current.set(name, value);
        else current.delete(name);
        return current;
      },
      { replace: true },
    );
  const {
    data: entries,
    error,
    refetch,
  } = useWorklogs({
    from: week,
    to: days[6]!,
    projectId: filter.projectId,
    memberId: everyone ? undefined : who,
  });

  const total = entries?.reduce((sum, e) => sum + e.minutes, 0) ?? 0;
  const capacity = members
    .filter((m) => (everyone ? m.status === 'ACTIVE' : m.id === who))
    .reduce((sum, m) => sum + m.weeklyCapacityMinutes, 0);
  const perProject = [...Map.groupBy(entries ?? [], (e) => e.projectId)]
    .map(([id, own]) => ({ id, minutes: own.reduce((sum, e) => sum + e.minutes, 0) }))
    .sort((a, b) => b.minutes - a.minutes);
  return (
    <Page
      title="Time tracking"
      heading={
        <div className="flex items-center gap-1">
          <h1 className="mr-3 text-xl">Time tracking</h1>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Previous week"
            onClick={() => set('week', addDays(week, -7))}
          >
            <ChevronLeft />
          </Button>
          <span className="tnum min-w-32 text-center text-sm text-ink-2" aria-live="polite">
            {week === thisWeek ? 'This week' : `${formatDay(week)} – ${formatDay(days[6])}`}
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Next week"
            disabled={week >= thisWeek}
            onClick={() => set('week', addDays(week, 7) >= thisWeek ? null : addDays(week, 7))}
          >
            <ChevronRight />
          </Button>
        </div>
      }
      actions={
        <>
          <Select
            aria-label="Person"
            className="w-44"
            value={who}
            onChange={(next) => set('who', next === me.id ? null : next)}
            options={[
              ...members.map((m) => ({ value: m.id, label: m.id === me.id ? `${m.name} (you)` : m.name })),
              { value: 'all', label: 'Everyone' },
            ]}
          />
          <ProjectFilter filter={filter} />
          <Button variant="primary" onClick={() => setDraft({})}>
            Log time
          </Button>
        </>
      }
    >
      {draft && <WorklogDialog {...draft} onClose={() => setDraft(null)} />}
      {error ? (
        <Panel>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Panel>
      ) : !entries ? (
        <Panel>
          <SkeletonRows />
        </Panel>
      ) : (
        <>
          <Figures
            items={[
              { label: 'Logged', value: formatDuration(total) },
              { label: 'Weekly capacity', value: formatDuration(capacity) },
              { label: 'Of capacity', value: `${percent(total, capacity)}%` },
              { label: 'Entries', value: entries.length },
            ]}
          />
          {entries.length === 0 ? (
            <Panel>
              <EmptyState
                icon={Clock}
                title="No time logged in this week"
                action={week === thisWeek && <Button onClick={() => setDraft({})}>Log time</Button>}
              >
                Logged time shows up here per issue and day, and counts towards project reports.
              </EmptyState>
            </Panel>
          ) : (
            <>
              <Panel title="Week">
                <Timesheet
                  entries={entries}
                  days={days}
                  everyone={everyone}
                  onLog={who === me.id ? setDraft : undefined}
                />
              </Panel>
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,3fr)]">
                <Panel title="Entries">
                  <Entries entries={entries} everyone={everyone} />
                </Panel>
                <Panel title="By project">
                  <BarList
                    labelClassName="w-32"
                    valueClassName="w-16"
                    rows={perProject.map(({ id, minutes }) => ({
                      key: id,
                      value: minutes,
                      shown: formatDuration(minutes),
                      label: (
                        <span className="truncate">
                          {projects.find((p) => p.id === id)?.name ?? 'Deleted project'}
                        </span>
                      ),
                    }))}
                  />
                </Panel>
              </div>
            </>
          )}
        </>
      )}
    </Page>
  );
}
