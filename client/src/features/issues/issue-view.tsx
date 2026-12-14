import {
  TRASH_DAYS,
  canDeleteIssue,
  formatDuration,
  type IssueDetail,
  type UpdateIssueInput,
} from '@worknest/shared';
import { Ellipsis, Link2, Maximize2, Trash2, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import { ConfirmDialog } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { EmptyState, ErrorState, Notice, Progress, SkeletonRows } from '@/components/ui/surface';
import { ActivityList } from '@/features/activity/activity-list';
import { useSession } from '@/features/auth/session';
import { isOpen, useProject } from '@/features/projects/api';
import { useWorklogs } from '@/features/worklogs/api';
import { WorklogDialog } from '@/features/worklogs/worklog-dialog';
import { WorklogList } from '@/features/worklogs/worklog-list';
import { formatDateTime, plural } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useDeleteIssue, useIssueActivity, useUpdateIssue } from './api';
import {
  AssigneeSelect,
  ComponentsSelect,
  EstimateInput,
  LabelsSelect,
  ParentSelect,
  PointsInput,
  PrioritySelect,
  SprintSelect,
  StatusSelect,
  TypeSelect,
} from './fields';
import { IssueComments } from './issue-comments';
import { IssueLink, issueUrl } from './issue-link';
import { IssueAttachments, IssueChildren, IssueLinks } from './issue-sections';
import { IssueText } from './issue-text';

function IssueTitle({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const update = useUpdateIssue();
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    const title = draft?.trim();
    if (title && title !== issue.title) update.mutate({ issue, patch: { title } });
    setDraft(null);
  };
  if (disabled) return <h1 className="text-xl">{issue.title}</h1>;
  return (
    <h1 className="-mx-1.5 text-xl">
      <textarea
        aria-label="Title"
        rows={1}
        maxLength={200}
        value={draft ?? issue.title}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, ' '))}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className="field-sizing-content block w-full resize-none rounded-md border border-transparent bg-transparent px-1.5 py-0.5 hover:bg-sunken focus:border-accent focus:bg-surface focus:outline-none"
      />
    </h1>
  );
}

const Property = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="grid min-h-8 grid-cols-[6.5rem_minmax(0,1fr)] items-center">
    <dt className="text-sm text-ink-3">{label}</dt>
    <dd className="min-w-0 text-sm">{children}</dd>
  </div>
);

function Properties({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const update = useUpdateIssue();
  const set = (patch: Omit<UpdateIssueInput, 'version'>) => update.mutate({ issue, patch });
  const common = { variant: 'plain', disabled } as const;
  const planned = issue.type !== 'EPIC' && issue.type !== 'SUBTASK';
  return (
    <dl className="flex flex-col">
      <Property label="Status">
        <StatusSelect
          {...common}
          aria-label="Status"
          value={issue.status}
          onChange={(status) => set({ status })}
        />
      </Property>
      <Property label="Assignee">
        <AssigneeSelect
          {...common}
          aria-label="Assignee"
          value={issue.assigneeId}
          onChange={(assigneeId) => set({ assigneeId })}
        />
      </Property>
      <Property label="Priority">
        <PrioritySelect
          {...common}
          aria-label="Priority"
          value={issue.priority}
          onChange={(priority) => set({ priority })}
        />
      </Property>
      <Property label="Type">
        <TypeSelect {...common} aria-label="Type" value={issue.type} onChange={(type) => set({ type })} />
      </Property>
      {planned && (
        <Property label="Sprint">
          <SprintSelect
            {...common}
            aria-label="Sprint"
            projectId={issue.projectId}
            value={issue.sprintId}
            onChange={(sprintId) => set({ sprintId })}
          />
        </Property>
      )}
      {issue.type !== 'EPIC' && (
        <Property label="Parent">
          <ParentSelect
            {...common}
            aria-label="Parent"
            projectId={issue.projectId}
            type={issue.type}
            issueId={issue.id}
            value={issue.parentId}
            onChange={(parentId) => set({ parentId })}
          />
        </Property>
      )}
      <Property label="Due date">
        <DatePicker
          {...common}
          aria-label="Due date"
          value={issue.dueDate}
          onChange={(dueDate) => set({ dueDate })}
        />
      </Property>
      <Property label="Start date">
        <DatePicker
          {...common}
          aria-label="Start date"
          value={issue.startDate}
          onChange={(startDate) => set({ startDate })}
        />
      </Property>
      <Property label="Story points">
        <PointsInput
          disabled={disabled}
          value={issue.storyPoints}
          onChange={(storyPoints) => set({ storyPoints })}
        />
      </Property>
      <Property label="Estimate">
        <EstimateInput
          disabled={disabled}
          value={issue.estimateMinutes}
          onChange={(estimateMinutes) => set({ estimateMinutes })}
        />
      </Property>
      <Property label="Labels">
        <LabelsSelect
          {...common}
          aria-label="Labels"
          value={issue.labels}
          onChange={(labels) => set({ labels })}
        />
      </Property>
      <Property label="Components">
        <ComponentsSelect
          {...common}
          aria-label="Components"
          projectId={issue.projectId}
          value={issue.components}
          onChange={(components) => set({ components })}
        />
      </Property>
      <Property label="Reporter">
        <span className="flex items-center gap-2 px-1.5">
          <MemberAvatar id={issue.reporterId} tip={false} />
          <span className="truncate">
            <MemberName id={issue.reporterId} />
          </span>
        </span>
      </Property>
    </dl>
  );
}

function TimeTab({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const { data, error, refetch } = useWorklogs({ issueId: issue.id });
  const [logging, setLogging] = useState(false);
  const { estimateMinutes: estimate, loggedMinutes: logged } = issue;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="tnum text-sm">
            {formatDuration(logged)} logged
            {estimate ? (
              <span className={cn('text-ink-3', logged > estimate && 'text-danger')}>
                {' '}
                of {formatDuration(estimate)} estimated
                {logged > estimate && `, ${formatDuration(logged - estimate)} over`}
              </span>
            ) : null}
          </p>
          {estimate ? <Progress value={Math.min(logged, estimate)} max={estimate} label="Time used" /> : null}
        </div>
        {!disabled && <Button onClick={() => setLogging(true)}>Log time</Button>}
      </div>
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : data ? (
        <WorklogList entries={data} />
      ) : (
        <SkeletonRows rows={2} className="px-0" />
      )}
      {logging && <WorklogDialog issue={issue} onClose={() => setLogging(false)} />}
    </div>
  );
}

function HistoryTab({ issue }: { issue: IssueDetail }) {
  const { data, error, refetch } = useIssueActivity(issue.id);
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <SkeletonRows rows={3} className="px-0" />;
  return <ActivityList events={data} linkIssues={false} />;
}

export const copyIssueLink = async (key: string) => {
  await navigator.clipboard.writeText(issueUrl(key));
  toast.success(`Link to ${key} copied`);
};

/** Everything about one issue. Shown in the side panel and on its own page. */
export function IssueView({
  issue,
  onClose,
  onDeleted,
}: {
  issue: IssueDetail;
  /** Present in the side panel. */
  onClose?: () => void;
  onDeleted: () => void;
}) {
  const { member } = useSession();
  const { data: project } = useProject(issue.projectId);
  const remove = useDeleteIssue();
  const [deleting, setDeleting] = useState(false);
  const archived = project !== undefined && !isOpen(project);
  const subtasks = issue.children.filter((c) => c.type === 'SUBTASK').length;

  return (
    <div className="@container flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-4 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          {issue.parent && (
            <>
              <IssueLink
                issueKey={issue.parent.key}
                title={issue.parent.title}
                className="flex min-w-0 items-center gap-1.5 text-ink-2 hover:underline"
              >
                <TypeIcon type={issue.parent.type} label />
                <span className="hidden max-w-40 truncate sm:inline">{issue.parent.title}</span>
              </IssueLink>
              <span aria-hidden className="text-ink-3">
                /
              </span>
            </>
          )}
          <TypeIcon type={issue.type} label />
          <span className="font-mono text-sm">{issue.key}</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Copy link"
          onClick={() => void copyIssueLink(issue.key)}
        >
          <Link2 />
        </Button>
        {onClose && (
          <Button variant="ghost" size="icon" asChild>
            <Link to={`/issues/${issue.key}`} aria-label="Open full page">
              <Maximize2 />
            </Link>
          </Button>
        )}
        {canDeleteIssue(member, issue) && !archived && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More actions">
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void navigator.clipboard.writeText(issue.key)}>
                Copy key
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem danger onSelect={() => setDeleting(true)}>
                <Trash2 /> Delete issue…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {onClose && (
          <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${issue.key}?`}
        description={`"${issue.title}" moves to the trash with its comments, files and logged time${subtasks ? `, and so do its ${plural(subtasks, 'subtask')}` : ''}. You can restore it for ${TRASH_DAYS} days.`}
        action="Delete issue"
        onConfirm={() => remove.mutateAsync(issue).then(onDeleted)}
      />

      <div className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="grid gap-x-8 gap-y-6 px-4 py-5 sm:px-6 @3xl:grid-cols-[minmax(0,1fr)_17.5rem]">
          <div className="flex min-w-0 flex-col gap-6">
            {archived && <Notice>{project.name} is archived, so this issue is read-only.</Notice>}
            <IssueTitle key={`t${issue.id}`} issue={issue} disabled={archived} />
            <div className="border-y border-line py-2 @3xl:hidden">
              <Properties issue={issue} disabled={archived} />
            </div>
            <IssueText
              key={`d${issue.id}`}
              issue={issue}
              field="description"
              title="Description"
              empty="Add a description…"
              disabled={archived}
            />
            <IssueText
              key={`a${issue.id}`}
              issue={issue}
              field="acceptanceCriteria"
              title="Acceptance criteria"
              empty="What must be true for this to be done?"
              disabled={archived}
            />
            <IssueChildren issue={issue} disabled={archived} />
            <IssueLinks issue={issue} disabled={archived} />
            <IssueAttachments issue={issue} disabled={archived} />
            <Tabs defaultValue="comments" key={`c${issue.id}`}>
              <TabsList>
                <TabsTrigger value="comments">
                  Comments{' '}
                  {issue.commentCount > 0 && <span className="tnum text-ink-3">{issue.commentCount}</span>}
                </TabsTrigger>
                <TabsTrigger value="time">Time</TabsTrigger>
                <TabsTrigger value="history">History</TabsTrigger>
              </TabsList>
              <TabsContent value="comments" className="pt-4">
                <IssueComments issue={issue} disabled={archived} />
              </TabsContent>
              <TabsContent value="time" className="pt-4">
                <TimeTab issue={issue} disabled={archived} />
              </TabsContent>
              <TabsContent value="history" className="pt-2">
                <HistoryTab issue={issue} />
              </TabsContent>
            </Tabs>
          </div>
          <aside aria-label="Properties" className="min-w-0">
            <div className="hidden @3xl:block">
              <Properties issue={issue} disabled={archived} />
            </div>
            <p className="mt-4 border-t border-line pt-3 text-xs text-ink-3">
              Created {formatDateTime(issue.createdAt)}
              <br />
              Updated {formatDateTime(issue.updatedAt)}
              {issue.completedAt && (
                <>
                  <br />
                  Completed {formatDateTime(issue.completedAt)}
                </>
              )}
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

export const IssueNotFound = ({ issueKey }: { issueKey: string }) => (
  <EmptyState title={`${issueKey.toUpperCase()} was not found`}>It may have been deleted.</EmptyState>
);
