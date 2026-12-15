export const MAX_ACTIVE_USERS = 4;
export const MAX_ACTIVE_MEMBERS = 3;
export const SCHEMA_VERSION = 1;
export const API_PREFIX = '/api/v1';

export const ROLES = ['OWNER', 'MEMBER'] as const;
export type Role = (typeof ROLES)[number];

export const MEMBER_STATUSES = ['ACTIVE', 'DEACTIVATED'] as const;
export type MemberStatus = (typeof MEMBER_STATUSES)[number];

export const INVITATION_STATUSES = ['PENDING', 'ACCEPTED', 'REVOKED'] as const;

export const PROJECT_STATUSES = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ISSUE_TYPES = ['EPIC', 'STORY', 'TASK', 'BUG', 'FEATURE', 'IMPROVEMENT', 'SUBTASK'] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const ISSUE_STATUSES = ['BACKLOG', 'TO_DO', 'IN_PROGRESS', 'IN_REVIEW', 'TESTING', 'DONE'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

/** Statuses that count as work under way. */
export const ACTIVE_STATUSES: readonly IssueStatus[] = ['IN_PROGRESS', 'IN_REVIEW', 'TESTING'];

export const PRIORITIES = ['URGENT', 'HIGH', 'MEDIUM', 'LOW', 'NONE'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const LINK_TYPES = ['BLOCKS', 'RELATES_TO', 'DUPLICATES'] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export const SPRINT_STATUSES = ['PLANNED', 'ACTIVE', 'COMPLETED'] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const DEFAULT_STATUS_LABELS: Record<IssueStatus, string> = {
  BACKLOG: 'Backlog',
  TO_DO: 'To do',
  IN_PROGRESS: 'In progress',
  IN_REVIEW: 'In review',
  TESTING: 'Testing',
  DONE: 'Done',
};

export const DEFAULT_TYPE_LABELS: Record<IssueType, string> = {
  EPIC: 'Epic',
  STORY: 'Story',
  TASK: 'Task',
  BUG: 'Bug',
  FEATURE: 'Feature',
  IMPROVEMENT: 'Improvement',
  SUBTASK: 'Subtask',
};

export const DEFAULT_PRIORITY_LABELS: Record<Priority, string> = {
  URGENT: 'Urgent',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  NONE: 'No priority',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  ON_HOLD: 'On hold',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
};

export const SPRINT_STATUS_LABELS: Record<SprintStatus, string> = {
  PLANNED: 'Planned',
  ACTIVE: 'Active',
  COMPLETED: 'Completed',
};

export const ACTIVITY_TYPES = [
  'WORKSPACE_CREATED',
  'WORKSPACE_UPDATED',
  'CONFIG_UPDATED',
  'MEMBER_INVITED',
  'INVITATION_REVOKED',
  'MEMBER_JOINED',
  'MEMBER_UPDATED',
  'MEMBER_DEACTIVATED',
  'MEMBER_REACTIVATED',
  'PROJECT_CREATED',
  'PROJECT_UPDATED',
  'PROJECT_ARCHIVED',
  'PROJECT_RESTORED',
  'ISSUE_CREATED',
  'ISSUE_UPDATED',
  'ISSUE_STATUS_CHANGED',
  'ISSUE_ASSIGNED',
  'ISSUE_DELETED',
  'ISSUE_RESTORED',
  'ISSUE_PURGED',
  'ISSUE_LINKED',
  'ISSUE_UNLINKED',
  'COMMENT_ADDED',
  'COMMENT_EDITED',
  'COMMENT_DELETED',
  'ATTACHMENT_ADDED',
  'ATTACHMENT_DELETED',
  'WORKLOG_ADDED',
  'WORKLOG_UPDATED',
  'WORKLOG_DELETED',
  'SPRINT_CREATED',
  'SPRINT_UPDATED',
  'SPRINT_STARTED',
  'SPRINT_COMPLETED',
  'SPRINT_DELETED',
  'BACKUP_CREATED',
  'BACKUP_RESTORED',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export const NOTIFICATION_TYPES = [
  'ISSUE_ASSIGNED',
  'COMMENT',
  'MENTION',
  'STATUS_CHANGED',
  'DUE_SOON',
  'OVERDUE',
  'SPRINT_STARTED',
  'SPRINT_COMPLETED',
  'MEMBER_JOINED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** What people can choose to receive by email, and the notifications behind each choice. */
export const EMAIL_TOPICS = {
  assigned: ['ISSUE_ASSIGNED'],
  mentions: ['MENTION'],
  due: ['DUE_SOON', 'OVERDUE'],
  comments: ['COMMENT'],
  status: ['STATUS_CHANGED'],
  sprints: ['SPRINT_STARTED', 'SPRINT_COMPLETED'],
  team: ['MEMBER_JOINED'],
} as const satisfies Record<string, readonly NotificationType[]>;
export type EmailTopic = keyof typeof EMAIL_TOPICS;
export const EMAIL_TOPIC_NAMES = Object.keys(EMAIL_TOPICS) as [EmailTopic, ...EmailTopic[]];
/** Only what someone has to act on. Everything else is in the inbox anyway. */
export const DEFAULT_EMAIL_TOPICS: readonly EmailTopic[] = ['assigned', 'mentions', 'due'];

/** Issues that can be changed in one step. */
export const BULK_LIMIT = 200;

/** Deleted issues can be restored for this long. */
export const TRASH_DAYS = 30;

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Types the browser may display inline. Everything else is always downloaded. */
export const INLINE_IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/** Allowed uploads, keyed by extension. The server derives the stored type from here, not from the client. */
export const ATTACHMENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  log: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  json: 'application/json',
  zip: 'application/zip',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
