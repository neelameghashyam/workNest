import type { IssueSummary } from '@worknest/shared';
import { DueDate } from '@/components/common/due-date';
import { PriorityGlyph, StatusGlyph, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar } from '@/components/common/member';
import { Tip } from '@/components/ui/menu';
import { useConfig } from '@/features/auth/session';
import { IssueLink } from './issue-link';

/** A short list of issues for dashboards: one line each, nothing to edit. */
export function IssueLines({ issues, assignee }: { issues: IssueSummary[]; assignee?: boolean }) {
  const { statusLabels, priorityLabels } = useConfig();
  return (
    <ul className="@container py-1">
      {issues.map((issue) => (
        <li key={issue.id}>
          <IssueLink
            issueKey={issue.key}
            className="flex h-9 items-center gap-2.5 px-4 text-sm hover:bg-sunken focus-visible:outline-offset-[-2px]"
          >
            <Tip content={statusLabels[issue.status]}>
              <span className="flex">
                <StatusGlyph status={issue.status} />
                <span className="sr-only">{statusLabels[issue.status]}</span>
              </span>
            </Tip>
            <span className="hidden w-22 shrink-0 items-center gap-1.5 font-mono text-xs whitespace-nowrap text-ink-3 @lg:flex">
              <TypeIcon type={issue.type} label className="size-3.5" /> {issue.key}
            </span>
            <span className="min-w-0 flex-1 truncate">{issue.title}</span>
            <DueDate date={issue.dueDate} status={issue.status} className="text-xs text-ink-3" />
            <Tip content={priorityLabels[issue.priority]}>
              <span className="flex">
                <PriorityGlyph priority={issue.priority} />
                <span className="sr-only">{priorityLabels[issue.priority]} priority</span>
              </span>
            </Tip>
            {assignee && <MemberAvatar id={issue.assigneeId} />}
          </IssueLink>
        </li>
      ))}
    </ul>
  );
}
