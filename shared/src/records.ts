import { z } from 'zod';
import {
  ACTIVITY_TYPES,
  INVITATION_STATUSES,
  ISSUE_STATUSES,
  ISSUE_TYPES,
  LINK_TYPES,
  MEMBER_STATUSES,
  NOTIFICATION_TYPES,
  PRIORITIES,
  PROJECT_STATUSES,
  ROLES,
  SPRINT_STATUSES,
  EMAIL_TOPIC_NAMES,
} from './constants';
import type { RichTextDoc } from './richtext';

export const idSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, 'Invalid id');
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((v) => {
    const time = Date.parse(`${v}T00:00:00Z`);
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(v);
  }, 'Not a real date');
const timestamp = z.iso.datetime();
const storedDoc = z.custom<RichTextDoc>(
  (v) => typeof v === 'object' && v !== null && (v as { type?: unknown }).type === 'doc',
  'Invalid rich text',
);
const version = z.int().min(1);

export const workspaceSchema = z.object({
  id: idSchema,
  name: z.string(),
  ownerId: idSchema,
  timezone: z.string(),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const appConfigSchema = z.object({
  statusLabels: z.record(z.enum(ISSUE_STATUSES), z.string()),
  wipLimits: z.partialRecord(z.enum(ISSUE_STATUSES), z.int().min(1).max(99)),
  /** When null every move is allowed. Otherwise lists the statuses reachable from each status. */
  transitions: z.record(z.enum(ISSUE_STATUSES), z.array(z.enum(ISSUE_STATUSES))).nullable(),
  enabledTypes: z.array(z.enum(ISSUE_TYPES)),
  typeLabels: z.record(z.enum(ISSUE_TYPES), z.string()),
  priorityLabels: z.record(z.enum(PRIORITIES), z.string()),
  labels: z.array(z.string()),
  invitationTtlHours: z.int().min(1).max(336),
  dueReminderDays: z.int().min(0).max(14),
  membersManageSprints: z.boolean(),
  dailyBackups: z.boolean(),
});
export type AppConfig = z.infer<typeof appConfigSchema>;

export const memberSchema = z.object({
  id: idSchema,
  googleSub: z.string(),
  email: z.string(),
  name: z.string(),
  avatarUrl: z.string().nullable(),
  role: z.enum(ROLES),
  status: z.enum(MEMBER_STATUSES),
  weeklyCapacityMinutes: z.int().min(0),
  joinedAt: timestamp,
  deactivatedAt: timestamp.nullable(),
  /** Missing until the person changes the defaults. */
  emailTopics: z.array(z.enum(EMAIL_TOPIC_NAMES)).optional(),
});
export type MemberRecord = z.infer<typeof memberSchema>;

export const invitationSchema = z.object({
  id: idSchema,
  email: z.string(),
  tokenHash: z.string(),
  status: z.enum(INVITATION_STATUSES),
  invitedBy: idSchema,
  createdAt: timestamp,
  expiresAt: timestamp,
  resolvedAt: timestamp.nullable(),
  memberId: idSchema.nullable(),
});
export type InvitationRecord = z.infer<typeof invitationSchema>;

export const projectSchema = z.object({
  id: idSchema,
  key: z.string(),
  name: z.string(),
  description: storedDoc.nullable(),
  status: z.enum(PROJECT_STATUSES),
  leadId: idSchema,
  startDate: dateSchema.nullable(),
  endDate: dateSchema.nullable(),
  components: z.array(z.string()),
  issueCounter: z.int().min(0),
  createdBy: idSchema,
  createdAt: timestamp,
  updatedAt: timestamp,
  archivedAt: timestamp.nullable(),
  version,
});
export type Project = z.infer<typeof projectSchema>;

export const issueLinkSchema = z.object({ id: idSchema, type: z.enum(LINK_TYPES), issueId: idSchema });
export type IssueLink = z.infer<typeof issueLinkSchema>;

export const issueSchema = z.object({
  id: idSchema,
  key: z.string(),
  number: z.int().min(1),
  projectId: idSchema,
  type: z.enum(ISSUE_TYPES),
  title: z.string(),
  description: storedDoc.nullable(),
  acceptanceCriteria: storedDoc.nullable(),
  status: z.enum(ISSUE_STATUSES),
  priority: z.enum(PRIORITIES),
  assigneeId: idSchema.nullable(),
  reporterId: idSchema,
  labels: z.array(z.string()),
  components: z.array(z.string()),
  startDate: dateSchema.nullable(),
  dueDate: dateSchema.nullable(),
  estimateMinutes: z.int().min(0).nullable(),
  storyPoints: z.number().min(0).nullable(),
  parentId: idSchema.nullable(),
  sprintId: idSchema.nullable(),
  links: z.array(issueLinkSchema),
  rank: z.number(),
  completedAt: timestamp.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  version,
});
export type Issue = z.infer<typeof issueSchema>;

export const sprintScopeEventSchema = z.object({
  at: timestamp,
  issueId: idSchema,
  change: z.enum(['ADDED', 'REMOVED']),
});
export const burndownPointSchema = z.object({
  date: dateSchema,
  scope: z.number(),
  remaining: z.number().nullable(),
  ideal: z.number(),
});
export type BurndownPoint = z.infer<typeof burndownPointSchema>;

export const sprintResultSchema = z.object({
  committedPoints: z.number(),
  completedPoints: z.number(),
  committedIssues: z.int(),
  completedIssues: z.int(),
  completedIssueIds: z.array(idSchema),
  carriedOverIssueIds: z.array(idSchema),
  carriedOverTo: idSchema.nullable(),
  burndownPoints: z.array(burndownPointSchema),
  burndownIssues: z.array(burndownPointSchema),
});
export type SprintResult = z.infer<typeof sprintResultSchema>;

export const sprintSchema = z.object({
  id: idSchema,
  projectId: idSchema,
  name: z.string(),
  goal: storedDoc.nullable(),
  status: z.enum(SPRINT_STATUSES),
  startDate: dateSchema.nullable(),
  endDate: dateSchema.nullable(),
  startedAt: timestamp.nullable(),
  completedAt: timestamp.nullable(),
  committedIssueIds: z.array(idSchema),
  scopeLog: z.array(sprintScopeEventSchema),
  result: sprintResultSchema.nullable(),
  createdBy: idSchema,
  createdAt: timestamp,
  updatedAt: timestamp,
  version,
});
export type Sprint = z.infer<typeof sprintSchema>;

export const commentSchema = z.object({
  id: idSchema,
  issueId: idSchema,
  authorId: idSchema,
  body: storedDoc,
  createdAt: timestamp,
  editedAt: timestamp.nullable(),
  version,
});
export type Comment = z.infer<typeof commentSchema>;

export const worklogSchema = z.object({
  id: idSchema,
  issueId: idSchema,
  projectId: idSchema,
  memberId: idSchema,
  minutes: z.int().min(1),
  date: dateSchema,
  note: z.string(),
  createdAt: timestamp,
  updatedAt: timestamp,
});
export type Worklog = z.infer<typeof worklogSchema>;

export const attachmentSchema = z.object({
  id: idSchema,
  /** File id in the storage backend (a Google Drive file id in production). */
  fileId: z.string(),
  issueId: idSchema.nullable(),
  projectId: idSchema.nullable(),
  fileName: z.string(),
  mimeType: z.string(),
  size: z.int(),
  uploadedBy: idSchema,
  createdAt: timestamp,
});
export type Attachment = z.infer<typeof attachmentSchema>;

/** One deletion: the issue, its subtasks and everything that belonged to them, so all of it can come back. */
export const trashSchema = z.object({
  id: idSchema,
  issueId: idSchema,
  deletedAt: timestamp,
  deletedBy: idSchema,
  issues: z.array(issueSchema).min(1),
  comments: z.array(commentSchema),
  worklogs: z.array(worklogSchema),
  attachments: z.array(attachmentSchema),
  /** Links that other issues had to the deleted ones. */
  inboundLinks: z.array(z.object({ from: idSchema, link: issueLinkSchema })),
  /** Issues that lost their parent by this deletion. */
  detached: z.array(z.object({ issueId: idSchema, parentId: idSchema })),
});
export type TrashRecord = z.infer<typeof trashSchema>;

export const fieldChangeSchema = z.object({
  field: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
});
export type FieldChange = z.infer<typeof fieldChangeSchema>;

export const activityEventSchema = z.object({
  id: idSchema,
  at: timestamp,
  actorId: idSchema,
  type: z.enum(ACTIVITY_TYPES),
  summary: z.string(),
  projectId: idSchema.nullable(),
  issueId: idSchema.nullable(),
  issueKey: z.string().nullable(),
  changes: z.array(fieldChangeSchema),
});
export type ActivityEvent = z.infer<typeof activityEventSchema>;

/** Audit events are stored in one append-only file per UTC day. */
export const activitySegmentSchema = z.object({ id: idSchema, events: z.array(activityEventSchema) });
export type ActivitySegment = z.infer<typeof activitySegmentSchema>;

export const notificationSchema = z.object({
  id: idSchema,
  type: z.enum(NOTIFICATION_TYPES),
  title: z.string(),
  detail: z.string(),
  link: z.string(),
  issueId: idSchema.nullable(),
  actorId: idSchema.nullable(),
  createdAt: timestamp,
  readAt: timestamp.nullable(),
  mailedAt: timestamp.optional(),
});
export type Notification = z.infer<typeof notificationSchema>;

/** One inbox file per member, keyed by member id. */
export const inboxSchema = z.object({ id: idSchema, items: z.array(notificationSchema) });
export type Inbox = z.infer<typeof inboxSchema>;

/** Stored under the SHA-256 of the session token, so the file never reveals a usable token. */
export const sessionSchema = z.object({
  id: idSchema,
  memberId: idSchema,
  createdAt: timestamp,
  expiresAt: timestamp,
  userAgent: z.string(),
});
export type SessionRecord = z.infer<typeof sessionSchema>;

export const recoveryLogSchema = z.object({
  id: idSchema,
  at: timestamp,
  kind: z.enum(['JOURNAL_REPLAYED', 'RESTORE_COMPLETED', 'INDEX_REBUILT', 'CONFLICT_DETECTED']),
  detail: z.string(),
});
export type RecoveryLogEntry = z.infer<typeof recoveryLogSchema>;

/** Singletons live in system/workspace.json and system/app-config.json. */
export interface SystemRecords {
  workspace: Workspace;
  'app-config': AppConfig;
}
export const SYSTEM_SCHEMAS = { workspace: workspaceSchema, 'app-config': appConfigSchema };
export type SystemName = keyof SystemRecords;

export interface RecordTypes {
  members: MemberRecord;
  invitations: InvitationRecord;
  projects: Project;
  issues: Issue;
  sprints: Sprint;
  comments: Comment;
  worklogs: Worklog;
  activity: ActivitySegment;
  notifications: Inbox;
  attachments: Attachment;
  trash: TrashRecord;
  sessions: SessionRecord;
  recoveryLog: RecoveryLogEntry;
}
export type CollectionName = keyof RecordTypes;

export const RECORD_SCHEMAS: { [K in CollectionName]: z.ZodType<RecordTypes[K]> } = {
  members: memberSchema,
  invitations: invitationSchema,
  projects: projectSchema,
  issues: issueSchema,
  sprints: sprintSchema,
  comments: commentSchema,
  worklogs: worklogSchema,
  activity: activitySegmentSchema,
  notifications: inboxSchema,
  attachments: attachmentSchema,
  trash: trashSchema,
  sessions: sessionSchema,
  recoveryLog: recoveryLogSchema,
};
export const COLLECTIONS = Object.keys(RECORD_SCHEMAS) as CollectionName[];
