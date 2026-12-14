import { formatDuration, type IssueSummary, type SprintView } from '@worknest/shared';
import { DndContext, DragOverlay, useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ChevronRight, GripVertical, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Page } from '@/app/page';
import { DueDate } from '@/components/common/due-date';
import { PriorityGlyph, StatusLabel, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar } from '@/components/common/member';
import { RichTextPreview } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Select } from '@/components/ui/select';
import { Badge, ErrorState, Notice, SkeletonRows } from '@/components/ui/surface';
import { announcements, useIssueDnd } from '@/features/boards/use-issue-dnd';
import { useConfig } from '@/features/auth/session';
import { patchCached, useIssues, usePlanIssues } from '@/features/issues/api';
import { IssueFilterBar } from '@/features/issues/issue-filter-bar';
import { IssueLink } from '@/features/issues/issue-link';
import { IssueSigns } from '@/features/issues/issue-table';
import { QuickAdd } from '@/features/issues/quick-add';
import { useIssueFilters } from '@/features/issues/use-issue-filters';
import { isOpen, useCurrentProject } from '@/features/projects/api';
import { NoProject } from '@/features/projects/no-project';
import { plural } from '@/lib/format';
import { useStoredState } from '@/lib/use-stored-state';
import { cn } from '@/lib/utils';
import { useMayManageSprints, useSprints } from './api';
import { SprintDialog } from './sprint-dialogs';
import { SprintActions, SprintBadge, sprintDates } from './sprint-parts';

const BACKLOG = 'backlog';

function RowFace({
  issue,
  handle,
  checkbox,
}: {
  issue: IssueSummary;
  handle?: ReactNode;
  checkbox?: ReactNode;
}) {
  const { priorityLabels } = useConfig();
  return (
    <div className="flex h-9 items-center gap-2.5 pr-3 pl-1 text-sm">
      {handle ?? <span className="w-4" />}
      {checkbox ?? <span className="w-4" />}
      <TypeIcon type={issue.type} label />
      <span className="hidden w-18 shrink-0 sm:inline font-mono text-xs text-ink-3">{issue.key}</span>
      <IssueLink
        issueKey={issue.key}
        draggable={false}
        className={cn('min-w-0 truncate hover:underline', issue.status === 'DONE' && 'text-ink-3')}
      >
        {issue.title}
      </IssueLink>
      <IssueSigns issue={issue} />
      {issue.epic && (
        <span
          className="hidden max-w-40 min-w-0 items-center gap-1 text-xs text-ink-3 lg:flex"
          title={`Epic: ${issue.epic.title}`}
        >
          <TypeIcon type="EPIC" className="size-3.5 shrink-0" />
          <span className="sr-only">Epic: </span>
          <span className="truncate">{issue.epic.title}</span>
        </span>
      )}
      <span className="hidden gap-1 lg:flex">
        {issue.labels.slice(0, 2).map((label) => (
          <Badge key={label} className="font-normal">
            {label}
          </Badge>
        ))}
      </span>
      <span className="flex-1" />
      <DueDate date={issue.dueDate} status={issue.status} className="hidden text-xs sm:block" />
      <StatusLabel status={issue.status} className="hidden w-28 text-xs text-ink-2 md:inline-flex" />
      <span title={priorityLabels[issue.priority]}>
        <PriorityGlyph priority={issue.priority} />
        <span className="sr-only">{priorityLabels[issue.priority]}</span>
      </span>
      <span className="tnum w-6 text-right text-xs text-ink-2" title="Story points">
        {issue.storyPoints ?? '–'}
      </span>
      <MemberAvatar id={issue.assigneeId} />
    </div>
  );
}

function Row({
  issue,
  selected,
  onSelect,
  readOnly,
}: {
  issue: IssueSummary;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  readOnly: boolean;
}) {
  const { setNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({
    id: issue.id,
    disabled: readOnly,
  });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // The whole row follows the pointer. The handle adds the keyboard.
      onPointerDown={listeners?.onPointerDown as React.PointerEventHandler | undefined}
      className={cn(
        'group border-b border-line bg-surface last:border-0 hover:bg-sunken/60',
        selected && 'bg-accent-soft hover:bg-accent-soft',
        isDragging && 'opacity-35',
      )}
    >
      <RowFace
        issue={issue}
        handle={
          !readOnly && (
            <button
              type="button"
              aria-label={`Move ${issue.key}`}
              {...attributes}
              onKeyDown={listeners?.onKeyDown as React.KeyboardEventHandler | undefined}
              className="cursor-grab text-ink-3 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <GripVertical className="size-4" />
            </button>
          )
        }
        checkbox={
          !readOnly && (
            <Checkbox
              aria-label={`Select ${issue.key}`}
              checked={selected}
              onCheckedChange={(checked) => onSelect(checked === true)}
            />
          )
        }
      />
    </li>
  );
}

function Section({
  id,
  title,
  issues,
  summary,
  actions,
  goal,
  empty,
  readOnly,
  selection,
  onSelect,
  children,
}: {
  id: string;
  title: ReactNode;
  issues: IssueSummary[];
  summary: string;
  actions?: ReactNode;
  goal?: ReactNode;
  empty: string;
  readOnly: boolean;
  selection: ReadonlySet<string>;
  onSelect: (ids: string[], selected: boolean) => void;
  children?: ReactNode;
}) {
  const [closed, setClosed] = useStoredState<string[]>('backlog-closed', []);
  const open = !closed.includes(id);
  const { setNodeRef, isOver } = useDroppable({ id, disabled: readOnly });
  return (
    <section className="rounded-md border border-line bg-surface">
      <header className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          aria-label={open ? 'Collapse' : 'Expand'}
          onClick={() => setClosed(open ? [...closed, id] : closed.filter((c) => c !== id))}
          className="rounded-sm p-0.5 text-ink-3 hover:bg-sunken hover:text-ink"
        >
          <ChevronRight className={cn('size-4 transition-transform', open && 'rotate-90')} />
        </button>
        <h2 className="flex items-center gap-2 text-base">{title}</h2>
        <span className="tnum text-xs text-ink-3">{summary}</span>
        <div className="ml-auto flex items-center gap-1.5">{actions}</div>
      </header>
      {open && (
        <div
          ref={setNodeRef}
          className={cn('border-t border-line', isOver && 'outline-2 -outline-offset-2 outline-accent/50')}
        >
          {goal}
          <SortableContext items={issues.map((i) => i.id)} strategy={verticalListSortingStrategy}>
            <ul>
              {issues.map((issue) => (
                <Row
                  key={issue.id}
                  issue={issue}
                  readOnly={readOnly}
                  selected={selection.has(issue.id)}
                  onSelect={(selected) => onSelect([issue.id], selected)}
                />
              ))}
            </ul>
          </SortableContext>
          {issues.length === 0 && <p className="px-4 py-5 text-center text-sm text-ink-3">{empty}</p>}
          {children}
        </div>
      )}
    </section>
  );
}

const summarize = (issues: IssueSummary[]) => {
  const points = issues.reduce((sum, i) => sum + (i.storyPoints ?? 0), 0);
  const minutes = issues.reduce((sum, i) => sum + (i.estimateMinutes ?? 0), 0);
  return [
    plural(issues.length, 'issue'),
    points && plural(points, 'point'),
    minutes && formatDuration(minutes),
  ]
    .filter(Boolean)
    .join(' · ');
};

export function Component() {
  const { project, isPending, error: projectError, refetch: retryProjects } = useCurrentProject();
  const { data: sprints } = useSprints(project?.id);
  const state = useIssueFilters();
  const { data, error, refetch } = useIssues(
    { ...state.filters, projectId: project?.id, sort: 'rank' },
    Boolean(project),
  );
  const plan = usePlanIssues();
  const mayManage = useMayManageSprints();
  const [creating, setCreating] = useState(false);
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());

  const open = useMemo(() => (sprints ?? []).filter((s) => s.status !== 'COMPLETED'), [sprints]);
  const wanted = state.filters.type;
  const lists = useMemo(() => {
    const result: Record<string, IssueSummary[]> = { [BACKLOG]: [] };
    for (const sprint of open) result[sprint.id] = [];
    for (const issue of [...(data ?? [])].sort((a, b) => a.rank - b.rank)) {
      if ((issue.type === 'EPIC' || issue.type === 'SUBTASK') && !wanted?.includes(issue.type)) continue;
      if (issue.sprintId) result[issue.sprintId]?.push(issue);
      else if (issue.status !== 'DONE') result[BACKLOG]!.push(issue);
    }
    return result;
  }, [data, open, wanted]);

  const dnd = useIssueDnd({
    lists,
    // Epics and subtasks are not planned themselves; the server would refuse them.
    canDrop: (issue) => issue.type !== 'EPIC' && issue.type !== 'SUBTASK',
    onDrop: ({ issue, to, beforeId, afterId, rank }) => {
      const sprintId = to === BACKLOG ? null : to;
      patchCached(issue.id, { sprintId, rank });
      plan.mutate({ issueIds: [issue.id], sprintId, beforeId, afterId, rank });
    },
  });

  if (!project)
    return (
      <NoProject
        title="Backlog"
        loading={isPending}
        error={projectError}
        onRetry={() => void retryProjects()}
      />
    );
  const readOnly = !isOpen(project);
  const select = (ids: string[], selected: boolean) =>
    setSelection((current) => {
      const next = new Set(current);
      for (const id of ids)
        if (selected) next.add(id);
        else next.delete(id);
      return next;
    });
  // Only what is still visible counts, so a filter never hides part of a bulk change.
  const chosen = Object.values(lists)
    .flat()
    .filter((i) => selection.has(i.id));
  const listName = (id: string) => open.find((s) => s.id === id)?.name ?? 'the backlog';
  const common = { readOnly, selection, onSelect: select };
  const running = open.some((s) => s.status === 'ACTIVE');

  const section = (sprint: SprintView) => (
    <Section
      key={sprint.id}
      id={sprint.id}
      title={
        <>
          <Link to={`/sprints/${sprint.id}`} className="hover:underline">
            {sprint.name}
          </Link>
          {sprint.status === 'ACTIVE' && <SprintBadge status="ACTIVE" />}
        </>
      }
      summary={`${sprintDates(sprint)} · ${summarize(dnd.itemsOf(sprint.id))}`}
      issues={dnd.itemsOf(sprint.id)}
      actions={
        <SprintActions sprint={sprint} disabled={readOnly} busy={running && sprint.status !== 'ACTIVE'} />
      }
      goal={<RichTextPreview doc={sprint.goal} className="border-b border-line px-4 py-2" />}
      empty={state.active ? 'No issues match these filters' : 'Drag issues here to plan this sprint'}
      {...common}
    >
      {!readOnly && (
        <QuickAdd
          className="m-1 w-auto"
          defaults={{ projectId: project.id, sprintId: sprint.id, status: 'TO_DO' }}
        />
      )}
    </Section>
  );

  return (
    <Page
      title="Backlog"
      crumbs={[{ label: project.name, to: `/projects/${project.key}` }]}
      actions={
        mayManage &&
        !readOnly && (
          <Button onClick={() => setCreating(true)}>
            <Plus /> New sprint
          </Button>
        )
      }
    >
      {creating && <SprintDialog projectId={project.id} onClose={() => setCreating(false)} />}
      {readOnly && <Notice>This project is archived, so the backlog cannot be changed.</Notice>}
      <IssueFilterBar state={state} projectId={project.id} hide={['sprint']} />
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data || !sprints ? (
        <SkeletonRows rows={10} />
      ) : (
        <DndContext {...dnd.context} accessibility={{ announcements: announcements(dnd.issues, listName) }}>
          <div className="flex flex-col gap-4 pb-16">
            {open.map(section)}
            <Section
              id={BACKLOG}
              title="Backlog"
              summary={summarize(dnd.itemsOf(BACKLOG))}
              issues={dnd.itemsOf(BACKLOG)}
              empty={state.active ? 'No issues match these filters' : 'The backlog is empty'}
              {...common}
            >
              {!readOnly && <QuickAdd className="m-1 w-auto" defaults={{ projectId: project.id }} />}
            </Section>
          </div>
          <DragOverlay dropAnimation={null}>
            {dnd.dragging && (
              <div className="rounded-md border border-line-strong bg-raised shadow-pop">
                <RowFace issue={dnd.dragging} />
              </div>
            )}
          </DragOverlay>
        </DndContext>
      )}
      {chosen.length > 0 && (
        <div
          role="region"
          aria-label="Selected issues"
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-md border border-line-strong bg-raised py-2 pr-2 pl-4 text-sm shadow-pop"
        >
          <span className="tnum whitespace-nowrap">{plural(chosen.length, 'issue')} selected</span>
          <Select
            aria-label="Move selected issues"
            className="w-44"
            value={null}
            placeholder="Move to…"
            options={[
              ...open.map((s) => ({ value: s.id, label: s.name })),
              { value: BACKLOG, label: 'Backlog' },
            ]}
            onChange={(to) =>
              plan.mutate(
                { issueIds: chosen.map((i) => i.id), sprintId: to === BACKLOG ? null : to },
                { onSuccess: () => setSelection(new Set()) },
              )
            }
          />
          <Button variant="ghost" onClick={() => setSelection(new Set())}>
            Clear
          </Button>
        </div>
      )}
    </Page>
  );
}
