import type { IssueSummary } from '@worknest/shared';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { DueDate } from '@/components/common/due-date';
import { PriorityGlyph, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar } from '@/components/common/member';
import { Badge, Progress } from '@/components/ui/surface';
import { useConfig } from '@/features/auth/session';
import { IssueLink } from '@/features/issues/issue-link';
import { IssueSigns } from '@/features/issues/issue-table';
import { cn } from '@/lib/utils';

export function CardFace({
  issue,
  showEpic = true,
  className,
}: {
  issue: IssueSummary;
  showEpic?: boolean;
  className?: string;
}) {
  const { priorityLabels } = useConfig();
  const { epic, progress } = issue;
  return (
    <div
      className={cn('flex flex-col gap-2 rounded-md border border-line bg-raised p-2.5 text-sm', className)}
    >
      <div className="flex items-start gap-2">
        <span className={cn('min-w-0 flex-1 break-words', issue.status === 'DONE' && 'text-ink-2')}>
          {issue.title}
        </span>
        {issue.assigneeId && <MemberAvatar id={issue.assigneeId} />}
      </div>
      {showEpic && epic && (
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-2" title={`Epic: ${epic.title}`}>
          <TypeIcon type="EPIC" className="size-3.5 shrink-0" />
          <span className="sr-only">Epic: </span>
          <span className="truncate">{epic.title}</span>
        </span>
      )}
      {issue.type === 'EPIC' && progress.total > 0 && (
        <Progress value={progress.done} max={progress.total} label={`Issues of ${issue.key} done`} />
      )}
      {issue.labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {issue.labels.map((label) => (
            <Badge key={label} className="h-4.5 font-normal">
              {label}
            </Badge>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3">
        <span className="flex items-center gap-1.5 font-mono">
          <TypeIcon type={issue.type} className="size-3.5" label /> {issue.key}
        </span>
        {issue.priority !== 'NONE' && (
          <span title={`Priority: ${priorityLabels[issue.priority]}`}>
            <PriorityGlyph priority={issue.priority} className="size-3.5" />
            <span className="sr-only">{priorityLabels[issue.priority]}</span>
          </span>
        )}
        <DueDate date={issue.dueDate} status={issue.status} />
        <IssueSigns issue={issue} />
        {issue.storyPoints !== null && (
          <span className="tnum ml-auto rounded-sm bg-sunken px-1.5 text-ink-2" title="Story points">
            {issue.storyPoints}
            <span className="sr-only"> story points</span>
          </span>
        )}
      </div>
    </div>
  );
}

/** One link that opens the issue and can be dragged with the pointer or the space bar. */
export function IssueCard({
  issue,
  disabled,
  showEpic,
}: {
  issue: IssueSummary;
  disabled: boolean;
  showEpic: boolean;
}) {
  const { setNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({
    id: issue.id,
    disabled,
  });
  const { role: _role, ...aria } = attributes;
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <IssueLink
        issueKey={issue.key}
        draggable={false}
        {...listeners}
        {...(disabled ? {} : aria)}
        aria-roledescription="draggable issue"
        className={cn('block touch-manipulation rounded-md', isDragging && 'opacity-35')}
      >
        <CardFace issue={issue} showEpic={showEpic} className="hover:border-line-strong" />
      </IssueLink>
    </li>
  );
}
