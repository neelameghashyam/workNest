import type { IssueSummary } from '@worknest/shared';
import {
  closestCenter,
  getFirstCollision,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useCallback, useMemo, useState } from 'react';

type Lists = Record<string, string[]>;
export interface Drop {
  issue: IssueSummary;
  from: string;
  to: string;
  /** The issues right above and below the new place. */
  beforeId: string | null;
  afterId: string | null;
  /** A provisional rank between those two, replaced by the server's answer. */
  rank: number;
}

/** Dragging issues within and between lists. The lists change on screen while dragging and report one drop. */
export function useIssueDnd({
  lists,
  canDrop = () => true,
  onDrop,
}: {
  lists: Record<string, IssueSummary[]>;
  canDrop?: (issue: IssueSummary, to: string) => boolean;
  onDrop: (drop: Drop) => void;
}) {
  const issues = useMemo(
    () => new Map(Object.values(lists).flatMap((list) => list.map((i) => [i.id, i]))),
    [lists],
  );
  const settled = useMemo(
    () => Object.fromEntries(Object.entries(lists).map(([id, list]) => [id, list.map((i) => i.id)])) as Lists,
    [lists],
  );
  const [drag, setDrag] = useState<{ issue: IssueSummary; from: string; lists: Lists } | null>(null);
  const current = drag?.lists ?? settled;
  const listOf = (id: UniqueIdentifier, within: Lists) =>
    id in within ? String(id) : Object.keys(within).find((key) => within[key]!.includes(String(id)));

  const sensors = useSensors(
    // A small distance keeps plain clicks working.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter opens the issue, so only the space bar picks it up.
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );

  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const hits = args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);
      const over = getFirstCollision(hits, 'id');
      if (over === null) return [];
      const members = current[String(over)];
      if (!members?.length) return [{ id: over }];
      // Over a list: aim at the nearest issue inside it.
      const nearest = closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => members.includes(String(c.id))),
      });
      return nearest.length ? nearest : [{ id: over }];
    },
    [current],
  );

  const onDragStart = ({ active }: DragStartEvent) => {
    const issue = issues.get(String(active.id));
    const from = listOf(active.id, settled);
    if (issue && from) setDrag({ issue, from, lists: settled });
  };
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !drag) return;
    const id = String(active.id);
    const from = listOf(id, drag.lists);
    const to = listOf(over.id, drag.lists);
    if (!from || !to || from === to || !canDrop(drag.issue, to)) return;
    const target = drag.lists[to]!;
    const at = target.indexOf(String(over.id));
    const box = active.rect.current.translated;
    const below = box !== null && box.top + box.height / 2 > over.rect.top + over.rect.height / 2;
    const index = at < 0 ? target.length : at + (below ? 1 : 0);
    setDrag({
      ...drag,
      lists: {
        ...drag.lists,
        [from]: drag.lists[from]!.filter((other) => other !== id),
        [to]: [...target.slice(0, index), id, ...target.slice(index)],
      },
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDrag(null);
    if (!over || !drag) return;
    const id = String(active.id);
    const to = listOf(id, drag.lists)!;
    let list = drag.lists[to]!;
    const at = list.indexOf(String(over.id));
    if (at >= 0) list = arrayMove(list, list.indexOf(id), at);
    if (to === drag.from && list.join() === settled[to]?.join()) return;
    const index = list.indexOf(id);
    const beforeId = list[index - 1] ?? null;
    const afterId = list[index + 1] ?? null;
    const above = beforeId && issues.get(beforeId)?.rank;
    const below = afterId && issues.get(afterId)?.rank;
    const rank =
      typeof above === 'number' && typeof below === 'number'
        ? (above + below) / 2
        : typeof above === 'number'
          ? above + 1
          : typeof below === 'number'
            ? below - 1
            : drag.issue.rank;
    onDrop({ issue: drag.issue, from: drag.from, to, beforeId, afterId, rank });
  };

  return {
    /** Issues of one list in the order shown right now. */
    itemsOf: (id: string) => (current[id] ?? []).flatMap((issue) => issues.get(issue) ?? []),
    dragging: drag?.issue ?? null,
    context: {
      sensors,
      collisionDetection,
      onDragStart,
      onDragOver,
      onDragEnd,
      onDragCancel: () => setDrag(null),
    },
    issues,
  };
}

interface Spoken {
  active: { id: UniqueIdentifier };
  over: { id: UniqueIdentifier } | null;
}
/** Spoken feedback for keyboard and screen reader users, with issue keys in place of ids. */
export const announcements = (issues: Map<string, IssueSummary>, listName: (id: string) => string) => {
  const name = (id: UniqueIdentifier) => issues.get(String(id))?.key ?? listName(String(id));
  return {
    onDragStart: ({ active }: Pick<Spoken, 'active'>) => `Picked up ${name(active.id)}`,
    onDragOver: ({ active, over }: Spoken) =>
      over ? `${name(active.id)} is over ${name(over.id)}` : `${name(active.id)} is not over a list`,
    onDragEnd: ({ active, over }: Spoken) => `${name(active.id)} was ${over ? 'dropped' : 'put back'}`,
    onDragCancel: ({ active }: Pick<Spoken, 'active'>) => `${name(active.id)} was put back`,
  };
};
