import { addDays, eachDay, todayIn, type BurndownPoint, type Issue, type Sprint } from '@worknest/shared';

type Measure = 'points' | 'issues';

/**
 * Daily scope and remaining work for a started sprint. Scope is replayed from the committed issues and
 * the recorded additions and removals; an issue counts as finished from the day it was completed.
 */
export function burndown(
  sprint: Sprint,
  issues: ReadonlyMap<string, Issue>,
  options: { timezone: string; now: Date; measure: Measure },
): BurndownPoint[] {
  if (!sprint.startedAt || !sprint.startDate || !sprint.endDate) return [];
  const { timezone, now, measure } = options;
  const localDay = (at: string) => todayIn(timezone, new Date(at));
  const lastKnown = sprint.completedAt ? localDay(sprint.completedAt) : todayIn(timezone, now);
  const end = lastKnown > sprint.endDate ? lastKnown : sprint.endDate;
  const days = eachDay(sprint.startDate, end);
  const weight = (id: string) => {
    const issue = issues.get(id);
    if (!issue) return 0;
    return measure === 'issues' ? 1 : (issue.storyPoints ?? 0);
  };
  const sum = (ids: Iterable<string>) => [...ids].reduce((total, id) => total + weight(id), 0);

  const committed = sum(sprint.committedIssueIds);
  const plannedDays = Math.max(1, eachDay(sprint.startDate, sprint.endDate).length - 1);
  const scope = new Set(sprint.committedIssueIds);
  const log = [...sprint.scopeLog].sort((a, b) => a.at.localeCompare(b.at));
  let cursor = 0;

  return days.map((date, index) => {
    while (cursor < log.length && localDay(log[cursor]!.at) < addDays(date, 1)) {
      const event = log[cursor++]!;
      if (event.change === 'ADDED') scope.add(event.issueId);
      else scope.delete(event.issueId);
    }
    const open = [...scope].filter((id) => {
      const completedAt = issues.get(id)?.completedAt;
      return !completedAt || localDay(completedAt) > date;
    });
    return {
      date,
      scope: sum(scope),
      remaining: date > lastKnown ? null : sum(open),
      ideal: Math.max(0, Math.round((committed * (1 - index / plannedDays) + Number.EPSILON) * 10) / 10),
    };
  });
}
