import {
  DEFAULT_PRIORITY_LABELS,
  DEFAULT_STATUS_LABELS,
  DEFAULT_TYPE_LABELS,
  ISSUE_TYPES,
  type AppConfig,
} from '@worknest/shared';

export const defaultConfig = (): AppConfig => ({
  statusLabels: { ...DEFAULT_STATUS_LABELS },
  wipLimits: {},
  transitions: null,
  enabledTypes: [...ISSUE_TYPES],
  typeLabels: { ...DEFAULT_TYPE_LABELS },
  priorityLabels: { ...DEFAULT_PRIORITY_LABELS },
  labels: [],
  invitationTtlHours: 48,
  dueReminderDays: 1,
  membersManageSprints: true,
  dailyBackups: true,
});
