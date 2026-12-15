import { ISSUE_STATUSES, PRIORITIES, type IssueSummary } from '@worknest/shared';
import { createElement, type ReactNode } from 'react';
import { PriorityGlyph, StatusGlyph, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar } from '@/components/common/member';
import { useConfig } from '@/features/auth/session';
import { plural } from '@/lib/format';
import { useProjects } from '@/features/projects/api';
import { useMembers } from '@/features/team/api';
import { useEpics } from './api';

export const GROUPS = [
  { value: 'none', label: 'Nothing' },
  { value: 'status', label: 'Status' },
  { value: 'assignee', label: 'Assignee' },
  { value: 'priority', label: 'Priority' },
  { value: 'type', label: 'Type' },
  { value: 'epic', label: 'Epic' },
  { value: 'project', label: 'Project' },
] as const;
export type GroupBy = (typeof GROUPS)[number]['value'];

export interface IssueGroup {
  key: string;
  label: string;
  icon: ReactNode;
  /** Said after the label. */
  note?: string;
  issues: IssueSummary[];
}

/** An epic counts as part of itself, so its card stands next to its issues. */
export const epicIdOf = (issue: IssueSummary) =>
  issue.type === 'EPIC' ? issue.id : (issue.epic?.id ?? null);

/** Splits a list into labelled groups in a fixed, meaningful order. Empty groups are left out. */
export function useGroupIssues(projectId?: string) {
  const { statusLabels, priorityLabels, typeLabels, enabledTypes } = useConfig();
  const { data: members = [] } = useMembers();
  const { data: projects = [] } = useProjects();
  const { data: epics = [] } = useEpics(projectId);
  return (issues: IssueSummary[], by: string): IssueGroup[] => {
    const collect = (
      keys: readonly (string | null)[],
      read: (issue: IssueSummary) => string | null,
      describe: (key: string | null) => Omit<IssueGroup, 'key' | 'issues'>,
    ) => {
      const known = [...new Set([...keys, ...issues.map(read)])];
      return known
        .map((key) => ({
          key: key ?? 'none',
          ...describe(key),
          issues: issues.filter((i) => read(i) === key),
        }))
        .filter((group) => group.issues.length > 0);
    };
    switch (by) {
      case 'status':
        return collect(
          ISSUE_STATUSES,
          (i) => i.status,
          (key) => {
            const status = key as IssueSummary['status'];
            return { label: statusLabels[status], icon: createElement(StatusGlyph, { status }) };
          },
        );
      case 'priority':
        return collect(
          PRIORITIES,
          (i) => i.priority,
          (key) => {
            const priority = key as IssueSummary['priority'];
            return { label: priorityLabels[priority], icon: createElement(PriorityGlyph, { priority }) };
          },
        );
      case 'type':
        return collect(
          enabledTypes,
          (i) => i.type,
          (key) => {
            const type = key as IssueSummary['type'];
            return { label: typeLabels[type], icon: createElement(TypeIcon, { type }) };
          },
        );
      case 'assignee':
        return collect(
          [...members.map((m) => m.id), null],
          (i) => i.assigneeId,
          (id) => ({
            label: id ? (members.find((m) => m.id === id)?.name ?? 'Former member') : 'Unassigned',
            icon: createElement(MemberAvatar, { id, tip: false }),
          }),
        );
      case 'epic': {
        // Epics that are new here come from the issues themselves, and issues without one are always last.
        const found = issues.map(epicIdOf).filter((id) => id !== null);
        return collect([...epics.map((e) => e.id), ...found, null], epicIdOf, (id) => {
          if (!id) return { label: 'No epic', icon: null };
          const epic = epics.find((e) => e.id === id);
          const name = epic?.title ?? issues.find((i) => i.epic?.id === id)?.epic?.title;
          return {
            label: name ?? issues.find((i) => i.id === id)?.title ?? '',
            icon: createElement(TypeIcon, { type: 'EPIC' }),
            ...(epic?.progress.total
              ? { note: `${epic.progress.done} of ${plural(epic.progress.total, 'issue')} done` }
              : {}),
          };
        });
      }
      case 'project':
        return collect(
          projects.map((p) => p.id),
          (i) => i.projectId,
          (id) => ({
            label: projects.find((p) => p.id === id)?.name ?? '',
            icon: null,
          }),
        );
      default:
        return [{ key: 'all', label: '', icon: null, issues }];
    }
  };
}
