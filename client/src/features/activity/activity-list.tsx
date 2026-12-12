import type { ActivityEvent } from '@worknest/shared';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { EmptyState } from '@/components/ui/surface';
import { Tip } from '@/components/ui/menu';
import { IssueLink } from '@/features/issues/issue-link';
import { formatDateTime, formatDay, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';

const FIELDS: Record<string, string> = {
  title: 'Title',
  name: 'Name',
  type: 'Type',
  status: 'Status',
  priority: 'Priority',
  assigneeId: 'Assignee',
  leadId: 'Lead',
  labels: 'Labels',
  components: 'Components',
  startDate: 'Start date',
  endDate: 'End date',
  dueDate: 'Due date',
  estimateMinutes: 'Estimate',
  storyPoints: 'Story points',
  parentId: 'Parent',
  sprintId: 'Sprint',
  description: 'Description',
  acceptanceCriteria: 'Acceptance criteria',
  goal: 'Goal',
  timezone: 'Time zone',
  weekStartsOn: 'First day of the week',
  weeklyCapacityMinutes: 'Weekly capacity',
  statusLabels: 'Status names',
  wipLimits: 'Board limits',
  transitions: 'Allowed moves',
  enabledTypes: 'Issue types in use',
  typeLabels: 'Issue type names',
  priorityLabels: 'Priority names',
  invitationTtlHours: 'Hours an invitation works',
  dueReminderDays: 'Reminder days',
  membersManageSprints: 'Members manage sprints',
  dailyBackups: 'Daily backups',
};
const show = (value: string | null) =>
  value === null ? 'none' : /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDay(value) : value;

/** Lists and maps are stored as JSON, which says nothing to a reader. */
const readable = ({ from, to }: ActivityEvent['changes'][number]) =>
  (from !== null || to !== null) && ![from, to].some((v) => v !== null && /^[[{]/.test(v));

function Changes({ event }: { event: ActivityEvent }) {
  if (!event.changes.length) return null;
  return (
    <ul className="mt-0.5 text-xs text-ink-3">
      {event.changes.map((change) => (
        <li key={change.field}>
          {FIELDS[change.field] ?? change.field}
          {!readable(change) ? (
            ' edited'
          ) : (
            <>
              : <span className={cn(change.from && 'line-through')}>{show(change.from)}</span>{' '}
              <span aria-label="changed to">→</span> <span className="text-ink-2">{show(change.to)}</span>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/** The sentence without the issue key, which is shown as a link next to it. */
function Summary({ event, linkIssues }: { event: ActivityEvent; linkIssues: boolean }) {
  const { issueKey, summary } = event;
  const at = issueKey ? summary.indexOf(issueKey) : -1;
  if (!linkIssues || !issueKey || at < 0 || event.type === 'ISSUE_DELETED') return <>{summary}</>;
  return (
    <>
      {summary.slice(0, at)}
      <IssueLink issueKey={issueKey} className="font-medium hover:underline">
        {issueKey}
      </IssueLink>
      {summary.slice(at + issueKey.length)}
    </>
  );
}

export function ActivityList({
  events,
  linkIssues = true,
  compact,
  className,
}: {
  events: ActivityEvent[];
  linkIssues?: boolean;
  /** Leaves out the changed values. */
  compact?: boolean;
  className?: string;
}) {
  if (!events.length) return <EmptyState compact title="No activity yet" />;
  return (
    <ol className={cn('flex flex-col', className)}>
      {events.map((event) => (
        <li key={event.id} className="flex gap-2.5 py-1.5 text-sm">
          <MemberAvatar id={event.actorId} className="mt-px" />
          <div className="min-w-0 flex-1">
            <span className="font-medium">
              <MemberName id={event.actorId} />
            </span>{' '}
            <span className="text-ink-2">
              <Summary event={event} linkIssues={linkIssues} />
            </span>{' '}
            <Tip content={formatDateTime(event.at)}>
              <time dateTime={event.at} className="text-xs whitespace-nowrap text-ink-3">
                {timeAgo(event.at)}
              </time>
            </Tip>
            {!compact && <Changes event={event} />}
          </div>
        </li>
      ))}
    </ol>
  );
}
