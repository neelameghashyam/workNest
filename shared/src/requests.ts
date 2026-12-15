import { z } from 'zod';
import {
  BULK_LIMIT,
  ISSUE_STATUSES,
  ISSUE_TYPES,
  LINK_TYPES,
  PRIORITIES,
  PROJECT_STATUSES,
  EMAIL_TOPIC_NAMES,
} from './constants';
import { isValidTimeZone } from './dates';
import { dateSchema, idSchema } from './records';
import { richTextSchema } from './richtext';

const name = (max: number) =>
  z.string().trim().min(1, 'Required').max(max, `Keep it under ${max} characters`);
const uniqueTags = (max: number) =>
  z
    .array(z.string().trim().min(1).max(40))
    .max(max)
    .transform((tags) => [...new Set(tags)]);
const expectedVersion = z.int().min(1);
const timezone = z.string().refine(isValidTimeZone, 'Unknown time zone');

const datesInOrder = (v: { startDate?: string | null; endDate?: string | null }) =>
  !v.startDate || !v.endDate || v.startDate <= v.endDate;
const datesMessage = { message: 'End date must be on or after the start date', path: ['endDate'] };

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address'));

export const createInvitationSchema = z.object({ email: emailSchema });
export const invitationTokenSchema = z.object({ token: z.string().min(20).max(200) });
export const bootstrapSchema = z.object({
  token: z.string().trim().min(1, 'Required').max(200),
  workspaceName: name(60),
  timezone,
});
export const devLoginSchema = z.object({ email: emailSchema, name: name(60) });
export const updateMemberSchema = z
  .object({
    status: z.enum(['ACTIVE', 'DEACTIVATED']),
    weeklyCapacityMinutes: z.int().min(0).max(10_080),
  })
  .partial();

export const projectKeySchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,9}$/, 'Use 2–10 letters or digits, starting with a letter');

const projectOptional = {
  description: richTextSchema.nullable(),
  leadId: idSchema,
  startDate: dateSchema.nullable(),
  endDate: dateSchema.nullable(),
  components: uniqueTags(40),
  status: z.enum(PROJECT_STATUSES),
};
export const createProjectSchema = z
  .object({ ...z.object(projectOptional).partial().shape, key: projectKeySchema, name: name(80) })
  .refine(datesInOrder, datesMessage);
export const updateProjectSchema = z
  .object({ ...z.object({ ...projectOptional, name: name(80) }).partial().shape, version: expectedVersion })
  .refine(datesInOrder, datesMessage);

const issueOptional = {
  description: richTextSchema.nullable(),
  acceptanceCriteria: richTextSchema.nullable(),
  status: z.enum(ISSUE_STATUSES),
  priority: z.enum(PRIORITIES),
  assigneeId: idSchema.nullable(),
  labels: uniqueTags(20),
  components: uniqueTags(20),
  startDate: dateSchema.nullable(),
  dueDate: dateSchema.nullable(),
  estimateMinutes: z.int().min(0).max(600_000).nullable(),
  storyPoints: z.number().min(0).max(100).nullable(),
  parentId: idSchema.nullable(),
  sprintId: idSchema.nullable(),
};
const issueRequired = { type: z.enum(ISSUE_TYPES), title: name(200) };
export const createIssueSchema = z.object({
  ...z.object(issueOptional).partial().shape,
  ...issueRequired,
  projectId: idSchema,
  attachmentIds: z.array(idSchema).max(50).optional(),
});
export const updateIssueSchema = z.object({
  ...z.object({ ...issueOptional, ...issueRequired }).partial().shape,
  version: expectedVersion,
});

/** `beforeId` / `afterId` are the issues shown directly above and below the drop position. */
export const moveIssueSchema = z.object({
  status: z.enum(ISSUE_STATUSES),
  beforeId: idSchema.nullish(),
  afterId: idSchema.nullish(),
  version: expectedVersion.optional(),
});
export const assignIssueSchema = z.object({
  assigneeId: idSchema.nullable(),
  version: expectedVersion.optional(),
});
export const createLinkSchema = z.object({ type: z.enum(LINK_TYPES), issueId: idSchema });
const idsSchema = z.array(idSchema).min(1).max(BULK_LIMIT, `Choose ${BULK_LIMIT} issues at most`);
/** One change for many issues. Labels are added and removed, so that the others on each issue stay. */
export const bulkUpdateSchema = z.object({
  issueIds: idsSchema,
  change: z
    .object({
      status: z.enum(ISSUE_STATUSES),
      priority: z.enum(PRIORITIES),
      assigneeId: idSchema.nullable(),
      sprintId: idSchema.nullable(),
      epicId: idSchema.nullable(),
      addLabels: uniqueTags(20),
      removeLabels: uniqueTags(20),
    })
    .partial()
    .refine((change) => Object.values(change).some((v) => v !== undefined), 'Choose what to change'),
});
export const bulkIdsSchema = z.object({ issueIds: idsSchema });
export const restoreManySchema = z.object({ ids: z.array(idSchema).min(1).max(BULK_LIMIT) });
/** Moves issues into a sprint, or to the backlog when `sprintId` is null, optionally to a certain position. */
export const planIssuesSchema = z.object({
  issueIds: idsSchema,
  sprintId: idSchema.nullable(),
  beforeId: idSchema.nullish(),
  afterId: idSchema.nullish(),
});

const list = z
  .string()
  .max(1000)
  .transform((v) =>
    v
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
const flag = z.enum(['true', 'false']).transform((v) => v === 'true');
export const issueQuerySchema = z
  .object({
    projectId: idSchema,
    status: list,
    type: list,
    priority: list,
    /** Member ids, or `none` for unassigned. */
    assigneeId: list,
    label: list,
    component: list,
    /** Ids of epics, or `none`. Covers the epic itself, its issues and their subtasks. */
    epicId: list,
    /** Sprint id, or `none` for the backlog. */
    sprintId: idSchema,
    parentId: idSchema,
    overdue: flag,
    open: flag,
    q: z.string().max(200),
    sort: z.enum(['rank', 'key', 'title', 'priority', 'status', 'dueDate', 'updatedAt', 'createdAt']),
    order: z.enum(['asc', 'desc']),
  })
  .partial();
export type IssueQuery = z.infer<typeof issueQuerySchema>;

export const createCommentSchema = z.object({ body: richTextSchema });
export const updateCommentSchema = z.object({ body: richTextSchema, version: expectedVersion });

export const worklogInputSchema = z.object({
  minutes: z.int().min(1, 'Log at least one minute').max(1440, 'A single entry cannot exceed 24 hours'),
  date: dateSchema,
  note: z.string().trim().max(500).default(''),
});

const sprintOptional = {
  goal: richTextSchema.nullable(),
  startDate: dateSchema.nullable(),
  endDate: dateSchema.nullable(),
};
export const createSprintSchema = z
  .object({ ...z.object(sprintOptional).partial().shape, projectId: idSchema, name: name(80) })
  .refine(datesInOrder, datesMessage);
export const updateSprintSchema = z
  .object({ ...z.object({ ...sprintOptional, name: name(80) }).partial().shape, version: expectedVersion })
  .refine(datesInOrder, datesMessage);
export const startSprintSchema = z
  .object({ startDate: dateSchema, endDate: dateSchema })
  .refine(datesInOrder, datesMessage);
/** Unfinished issues go to this sprint, or to the backlog when null. */
export const completeSprintSchema = z.object({ moveUnfinishedTo: idSchema.nullable() });

export const updateEmailSettingsSchema = z.object({ topics: z.array(z.enum(EMAIL_TOPIC_NAMES)).max(20) });

export const updateWorkspaceSchema = z
  .object({ name: name(60), timezone, weekStartsOn: z.union([z.literal(0), z.literal(1)]) })
  .partial();

export const updateConfigSchema = z
  .object({
    statusLabels: z.record(z.enum(ISSUE_STATUSES), name(30)),
    wipLimits: z.partialRecord(z.enum(ISSUE_STATUSES), z.int().min(1).max(99)),
    transitions: z.record(z.enum(ISSUE_STATUSES), z.array(z.enum(ISSUE_STATUSES))).nullable(),
    enabledTypes: z.array(z.enum(ISSUE_TYPES)).min(1, 'Keep at least one issue type'),
    typeLabels: z.record(z.enum(ISSUE_TYPES), name(30)),
    priorityLabels: z.record(z.enum(PRIORITIES), name(30)),
    labels: uniqueTags(100),
    invitationTtlHours: z.int().min(1).max(336),
    dueReminderDays: z.int().min(0).max(14),
    membersManageSprints: z.boolean(),
    dailyBackups: z.boolean(),
  })
  .partial();

export const resetWorkspaceSchema = z.object({
  /** The owner types the workspace name to confirm. */
  confirm: z.string(),
});

export const restoreBackupSchema = z.object({
  /** The owner types the workspace name to confirm. */
  confirm: z.string(),
  /** Checksum shown in the preview, so the restored file is the one that was reviewed. */
  checksum: z.string(),
});

export const activityQuerySchema = z.object({
  projectId: idSchema.optional(),
  issueId: idSchema.optional(),
  actorId: idSchema.optional(),
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export const rangeQuerySchema = z
  .object({
    from: dateSchema,
    to: dateSchema,
    projectId: idSchema,
    memberId: idSchema,
    issueId: idSchema,
  })
  .partial();
export const searchQuerySchema = z.object({ q: z.string().trim().min(1).max(200) });

export type CreateIssueInput = z.input<typeof createIssueSchema>;
export type UpdateIssueInput = z.input<typeof updateIssueSchema>;
export type BulkUpdateInput = z.input<typeof bulkUpdateSchema>;
export type PlanIssuesInput = z.input<typeof planIssuesSchema>;
export type MoveIssueInput = z.input<typeof moveIssueSchema>;
export type CreateProjectInput = z.input<typeof createProjectSchema>;
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;
export type CreateSprintInput = z.input<typeof createSprintSchema>;
export type UpdateSprintInput = z.input<typeof updateSprintSchema>;
export type WorklogInput = z.input<typeof worklogInputSchema>;
export type UpdateConfigInput = z.input<typeof updateConfigSchema>;
export type UpdateWorkspaceInput = z.input<typeof updateWorkspaceSchema>;
