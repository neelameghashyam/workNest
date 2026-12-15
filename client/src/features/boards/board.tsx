import {
  canTransition,
  ISSUE_STATUSES,
  type IssueStatus,
  type IssueSummary,
  type Priority,
  type ProjectView,
} from '@worknest/shared';
import { DndContext, DragOverlay, useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ChevronRight } from 'lucide-react';
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { StatusGlyph } from '@/components/common/glyphs';
import { useConfig } from '@/features/auth/session';
import { patchCached, useMoveIssue, useUpdateIssue } from '@/features/issues/api';
import { epicIdOf, useGroupIssues, type IssueGroup } from '@/features/issues/group-issues';
import { QuickAdd } from '@/features/issues/quick-add';
import { useStoredState } from '@/lib/use-stored-state';
import { cn } from '@/lib/utils';
import { CardFace, IssueCard } from './issue-card';
import { announcements, useIssueDnd } from './use-issue-dnd';

export type BoardGroup = 'none' | 'assignee' | 'priority' | 'epic';

const listId = (lane: string, status: IssueStatus) => `${lane}:${status}`;
const parse = (id: string) => {
  const cut = id.lastIndexOf(':');
  return { lane: id.slice(0, cut), status: id.slice(cut + 1) as IssueStatus };
};
/** What being in a lane means for an issue. */
const laneFields = (group: BoardGroup, lane: string) =>
  group === 'assignee'
    ? { assigneeId: lane === 'none' ? null : lane }
    : group === 'priority'
      ? { priority: lane as Priority }
      : group === 'epic'
        ? { parentId: lane === 'none' ? null : lane }
        : {};

const PAGE = 40;

function Column({
  id,
  name,
  issues,
  refused,
  readOnly,
  lane,
  showEpic,
  children,
}: {
  id: string;
  name: string;
  /** Part of a lane rather than a whole column. */
  lane: boolean;
  issues: IssueSummary[];
  refused: boolean;
  readOnly: boolean;
  showEpic: boolean;
  children?: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: readOnly });
  const [limit, setLimit] = useState(PAGE);
  const shown = issues.slice(0, limit);
  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-md bg-sunken p-1.5 transition-opacity 2xl:p-2',
        lane && 'min-h-24',
        isOver && !refused && 'outline-2 -outline-offset-2 outline-accent/50',
        refused && 'opacity-40',
      )}
    >
      <SortableContext items={shown.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ul aria-label={name} className="flex flex-col gap-2">
          {shown.map((issue) => (
            <IssueCard key={issue.id} issue={issue} disabled={readOnly} showEpic={showEpic} />
          ))}
        </ul>
      </SortableContext>
      {issues.length > limit && (
        <button
          type="button"
          className="h-7 text-sm text-ink-2 hover:underline"
          onClick={() => setLimit(limit + PAGE)}
        >
          Show {Math.min(PAGE, issues.length - limit)} more
        </button>
      )}
      {children}
    </div>
  );
}

export function Board({
  project,
  issues,
  group,
  manual,
  sprintId,
  readOnly,
}: {
  project: ProjectView;
  issues: IssueSummary[];
  group: BoardGroup;
  /** Cards can be put in any order. When sorted by a field, only the column can change. */
  manual: boolean;
  sprintId: string | null;
  readOnly: boolean;
}) {
  const config = useConfig();
  const move = useMoveIssue();
  const update = useUpdateIssue();
  const groupIssues = useGroupIssues(project.id);
  const [closed, setClosed] = useStoredState<string[]>('board-closed-lanes', []);
  // A sprint rarely holds issues in the backlog status, and an empty first column only takes space.
  const statuses = ISSUE_STATUSES.filter(
    (s) => s !== 'BACKLOG' || sprintId === null || issues.some((i) => i.status === 'BACKLOG'),
  );
  const found = groupIssues(issues, group);
  const lanes: IssueGroup[] = found.length ? found : [{ key: 'all', label: '', icon: null, issues: [] }];
  const laneKeys = lanes.map((l) => l.key).join();
  const lists = useMemo(
    () => {
      const result: Record<string, IssueSummary[]> = {};
      for (const lane of lanes)
        for (const status of ISSUE_STATUSES)
          result[listId(lane.key, status)] = lane.issues.filter((i) => i.status === status);
      return result;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lanes are rebuilt on every render from these
    [issues, group, laneKeys],
  );

  const mayDrop = (issue: IssueSummary, to: string) => {
    const { lane, status } = parse(to);
    // Epics stay in their own lane, and subtasks in that of their parent.
    const fixed = group === 'epic' && (issue.type === 'EPIC' || issue.type === 'SUBTASK');
    return canTransition(config, issue.status, status) && (!fixed || (epicIdOf(issue) ?? 'none') === lane);
  };
  const dnd = useIssueDnd({
    lists,
    canDrop: mayDrop,
    onDrop: ({ issue, from, to, beforeId, afterId, rank }) => {
      const { lane, status } = parse(to);
      if (!manual && from === to) return;
      const fields = parse(from).lane === lane ? {} : laneFields(group, lane);
      // Shown right away, so the card does not jump back while the request is prepared.
      patchCached(issue.id, { status, ...(manual ? { rank } : {}), ...fields });
      move.mutate({
        issue,
        status,
        rank: manual ? rank : issue.rank,
        ...(manual ? { beforeId, afterId } : {}),
      });
      if (Object.keys(fields).length) update.mutate({ issue, patch: fields });
    },
  });
  const columns = { gridTemplateColumns: `repeat(${statuses.length}, minmax(0, 1fr))` };
  const listName = (id: string) => config.statusLabels[parse(id).status] ?? 'the board';

  return (
    <DndContext {...dnd.context} accessibility={{ announcements: announcements(dnd.issues, listName) }}>
      {/* Reaches to the window edges, so the page has one scrollbar in the usual place. */}
      <div className="relative -mx-4 -mb-5 min-h-0 flex-1 overflow-auto pr-1.5 pl-4 [scrollbar-gutter:stable] sm:-mx-6 sm:pr-3.5 sm:pl-6 short:-mb-4">
        {/* All columns fit next to each other from a small laptop up. Narrower screens scroll sideways. */}
        <div
          className="flex min-h-full min-w-[calc(var(--columns)*14.5rem)] flex-col pb-4 lg:min-w-[calc(var(--columns)*10rem)]"
          style={{ '--columns': statuses.length } as CSSProperties}
        >
          <div className="sticky top-0 z-10 grid gap-2 bg-canvas pb-2 2xl:gap-3" style={columns}>
            {statuses.map((status) => {
              const count = lanes.reduce(
                (sum, lane) => sum + dnd.itemsOf(listId(lane.key, status)).length,
                0,
              );
              const limit = config.wipLimits[status];
              const over = limit !== undefined && count > limit;
              return (
                <h2 key={status} className="flex h-8 items-center gap-2 px-1 text-sm">
                  <StatusGlyph status={status} /> {config.statusLabels[status]}
                  <span
                    className={cn('tnum font-normal text-ink-3', over && 'font-medium text-danger')}
                    title={limit ? `Limit: ${limit}` : undefined}
                  >
                    {count}
                    {limit !== undefined && `/${limit}`}
                  </span>
                  {over && <span className="text-xs font-medium text-danger">Over limit</span>}
                </h2>
              );
            })}
          </div>
          {lanes.map((lane) => {
            const open = group === 'none' || !closed.includes(lane.key);
            return (
              <section
                key={lane.key}
                aria-label={lane.label || 'All issues'}
                className={group === 'none' ? 'flex flex-1 flex-col' : 'mb-3'}
              >
                {group !== 'none' && (
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() =>
                      setClosed(open ? [...closed, lane.key] : closed.filter((k) => k !== lane.key))
                    }
                    className="sticky left-0 mb-1.5 flex h-7 items-center gap-2 rounded-md px-1 text-sm font-medium hover:bg-line/50"
                  >
                    <ChevronRight
                      className={cn('size-4 text-ink-3 transition-transform', open && 'rotate-90')}
                      aria-hidden
                    />
                    {lane.icon} {lane.label}
                    <span className="tnum font-normal text-ink-3">{lane.issues.length}</span>
                    {lane.note && <span className="tnum text-xs font-normal text-ink-3">{lane.note}</span>}
                  </button>
                )}
                {open && (
                  <div className="grid flex-1 items-stretch gap-2 2xl:gap-3" style={columns}>
                    {statuses.map((status) => {
                      const id = listId(lane.key, status);
                      return (
                        <Column
                          key={id}
                          id={id}
                          name={config.statusLabels[status]}
                          issues={dnd.itemsOf(id)}
                          readOnly={readOnly}
                          lane={group !== 'none'}
                          refused={dnd.dragging !== null && !mayDrop(dnd.dragging, id)}
                          showEpic={group !== 'epic'}
                        >
                          {!readOnly && (
                            <QuickAdd
                              // One button per cell is a lot in lanes, so they appear when needed.
                              className={cn(
                                group !== 'none' &&
                                  'opacity-0 hover:opacity-100 focus:opacity-100 focus-within:opacity-100',
                              )}
                              defaults={{
                                projectId: project.id,
                                status,
                                sprintId,
                                ...laneFields(group, lane.key),
                              }}
                            />
                          )}
                        </Column>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>
        {dnd.dragging && (
          <CardFace
            issue={dnd.dragging}
            showEpic={group !== 'epic'}
            className="cursor-grabbing border-line-strong shadow-pop"
          />
        )}
      </DragOverlay>
    </DndContext>
  );
}
