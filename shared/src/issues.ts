import type { IssueStatus, IssueType, Priority } from './constants';
import type { AppConfig } from './records';

export const formatIssueKey = (projectKey: string, number: number) =>
  `${projectKey}-${String(number).padStart(3, '0')}`;

export const PRIORITY_ORDER: Record<Priority, number> = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3, NONE: 4 };

/** Epics hold ordinary issues, ordinary issues hold subtasks, subtasks hold nothing. */
export function canBeParent(parent: IssueType, child: IssueType): boolean {
  if (child === 'EPIC') return false;
  if (child === 'SUBTASK') return parent !== 'EPIC' && parent !== 'SUBTASK';
  return parent === 'EPIC';
}

export function canTransition(config: Pick<AppConfig, 'transitions'>, from: IssueStatus, to: IssueStatus) {
  return from === to || !config.transitions || config.transitions[from].includes(to);
}

export const isOverdue = (issue: { dueDate: string | null; status: IssueStatus }, today: string) =>
  issue.status !== 'DONE' && issue.dueDate !== null && issue.dueDate < today;
