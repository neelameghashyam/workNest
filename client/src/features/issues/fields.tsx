import {
  canBeParent,
  canTransition,
  formatDuration,
  ISSUE_STATUSES,
  parseDuration,
  PRIORITIES,
  type IssueStatus,
  type IssueType,
  type Priority,
} from '@worknest/shared';
import { PriorityGlyph, StatusGlyph, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar } from '@/components/common/member';
import { InlineInput } from '@/components/ui/inline-input';
import { MultiSelect, Select, type Option } from '@/components/ui/select';
import { useConfig, useSession } from '@/features/auth/session';
import { useProject } from '@/features/projects/api';
import { useSprints } from '@/features/sprints/api';
import { useMembers } from '@/features/team/api';
import type { ControlProps } from '@/components/ui/field';
import { useIssues } from './api';

/** Stands for "nobody", "no sprint" and the like, since an option always needs a value. */
const NONE = 'none';

interface FieldProps<T> extends Partial<ControlProps> {
  value: T;
  onChange: (value: T) => void;
  variant?: 'field' | 'plain';
  disabled?: boolean;
  'aria-label'?: string;
  className?: string;
}

export const useStatusOptions = (from?: IssueStatus): Option<IssueStatus>[] => {
  const config = useConfig();
  return ISSUE_STATUSES.map((status) => ({
    value: status,
    label: config.statusLabels[status],
    icon: <StatusGlyph status={status} />,
    disabled: from !== undefined && !canTransition(config, from, status),
  }));
};
/** Statuses the workflow does not allow from the current one are disabled, unless `anyStatus` is set. */
export function StatusSelect({
  value,
  anyStatus,
  ...props
}: FieldProps<IssueStatus> & { anyStatus?: boolean }) {
  return <Select {...props} value={value} options={useStatusOptions(anyStatus ? undefined : value)} />;
}

export const usePriorityOptions = (): Option<Priority>[] => {
  const { priorityLabels } = useConfig();
  return PRIORITIES.map((priority) => ({
    value: priority,
    label: priorityLabels[priority],
    icon: <PriorityGlyph priority={priority} />,
  }));
};
export const PrioritySelect = (props: FieldProps<Priority>) => (
  <Select {...props} options={usePriorityOptions()} />
);

export const useTypeOptions = (): Option<IssueType>[] => {
  const { enabledTypes, typeLabels } = useConfig();
  return enabledTypes.map((type) => ({
    value: type,
    label: typeLabels[type],
    icon: <TypeIcon type={type} />,
  }));
};
export function TypeSelect({ value, ...props }: FieldProps<IssueType>) {
  const { typeLabels } = useConfig();
  const options = useTypeOptions();
  // A type that was turned off later still shows on the issues that have it.
  if (!options.some((o) => o.value === value))
    options.push({ value, label: typeLabels[value], icon: <TypeIcon type={value} /> });
  return <Select {...props} value={value} options={options} />;
}

/** Members to choose from. `keep` stays listed after that person has left. */
export function useAssigneeOptions(keep?: string | null): Option[] {
  const { member: me } = useSession();
  const { data: members = [] } = useMembers();
  return [
    { value: NONE, label: 'Unassigned', icon: <MemberAvatar id={null} tip={false} /> },
    ...members
      .filter((m) => m.status === 'ACTIVE' || m.id === keep)
      .map((m) => ({
        value: m.id,
        label: m.name,
        icon: <MemberAvatar id={m.id} tip={false} />,
        ...(m.id === me.id ? { hint: 'You' } : {}),
      })),
  ];
}
export function AssigneeSelect({ value, onChange, ...props }: FieldProps<string | null>) {
  return (
    <Select
      {...props}
      value={value ?? NONE}
      options={useAssigneeOptions(value)}
      onChange={(id) => onChange(id === NONE ? null : id)}
    />
  );
}

export function SprintSelect({
  projectId,
  value,
  onChange,
  ...props
}: FieldProps<string | null> & { projectId: string }) {
  const { data: sprints = [] } = useSprints(projectId);
  const options = [
    { value: NONE, label: 'Backlog' },
    ...sprints
      .filter((s) => s.status !== 'COMPLETED' || s.id === value)
      .map((s) => ({
        value: s.id,
        label: s.name,
        disabled: s.status === 'COMPLETED',
        ...(s.status === 'ACTIVE' ? { hint: 'Active' } : {}),
      })),
  ];
  return (
    <Select
      {...props}
      value={value ?? NONE}
      options={options}
      onChange={(id) => onChange(id === NONE ? null : id)}
    />
  );
}

export function ParentSelect({
  projectId,
  type,
  issueId,
  value,
  onChange,
  ...props
}: FieldProps<string | null> & { projectId: string; type: IssueType; issueId?: string }) {
  const { data: issues = [] } = useIssues({ projectId, sort: 'key', order: 'desc' }, type !== 'EPIC');
  const options: Option[] = issues
    .filter((i) => i.id !== issueId && canBeParent(i.type, type))
    .map((i) => ({ value: i.id, label: `${i.key} ${i.title}`, icon: <TypeIcon type={i.type} /> }));
  if (type !== 'SUBTASK') options.unshift({ value: NONE, label: 'No parent' });
  return (
    <Select
      {...props}
      searchable
      value={value ?? (type === 'SUBTASK' ? null : NONE)}
      options={options}
      placeholder="Choose the parent issue"
      onChange={(id) => onChange(id === NONE ? null : id)}
    />
  );
}

export function LabelsSelect({ value, onChange, ...props }: FieldProps<string[]>) {
  const { labels } = useConfig();
  const options = [...new Set([...labels, ...value])].map((label) => ({ value: label, label }));
  return (
    <MultiSelect
      {...props}
      values={value}
      onChange={onChange}
      options={options}
      placeholder="No labels"
      onCreate={(label) => !value.includes(label) && onChange([...value, label])}
    />
  );
}
export function ComponentsSelect({
  projectId,
  value,
  onChange,
  ...props
}: FieldProps<string[]> & { projectId: string }) {
  const { data: project } = useProject(projectId);
  const options = [...new Set([...(project?.components ?? []), ...value])].map((c) => ({
    value: c,
    label: c,
  }));
  return (
    <MultiSelect
      {...props}
      values={value}
      onChange={onChange}
      options={options}
      placeholder={options.length ? 'No components' : 'None in this project'}
    />
  );
}

export const DURATION_HINT = 'Write something like 3h, 1h 30m or 2d';
export function EstimateInput({
  value,
  onChange,
  ...props
}: {
  value: number | null;
  onChange: (minutes: number | null) => void;
  disabled?: boolean;
}) {
  return (
    <InlineInput
      {...props}
      label="Estimate"
      placeholder="No estimate"
      value={value === null ? '' : formatDuration(value)}
      onCommit={(text) => {
        if (!text) return onChange(null);
        const minutes = parseDuration(text);
        if (minutes === null) return DURATION_HINT;
        if (minutes !== value) onChange(minutes);
      }}
    />
  );
}
export function PointsInput({
  value,
  onChange,
  ...props
}: {
  value: number | null;
  onChange: (points: number | null) => void;
  disabled?: boolean;
}) {
  return (
    <InlineInput
      {...props}
      label="Story points"
      placeholder="No points"
      value={value === null ? '' : String(value)}
      onCommit={(text) => {
        if (!text) return onChange(null);
        const points = Number(text.replace(',', '.'));
        if (!(points >= 0 && points <= 100)) return 'Story points go from 0 to 100';
        onChange(points);
      }}
    />
  );
}
