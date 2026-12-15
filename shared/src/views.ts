import type { EmailTopic, IssueStatus, IssueType, LinkType, Priority } from './constants';
import type {
  ActivityEvent,
  AppConfig,
  Attachment,
  BurndownPoint,
  Issue,
  MemberRecord,
  Notification,
  Project,
  RecoveryLogEntry,
  Sprint,
  Worklog,
  Workspace,
} from './records';

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export type Member = Omit<MemberRecord, 'googleSub' | 'emailTopics'>;

/** A verified Google account that is not a member yet. */
export interface PendingIdentity {
  email: string;
  name: string;
  avatarUrl: string | null;
}
export interface AuthStatus {
  authenticated: boolean;
  initialized: boolean;
  googleEnabled: boolean;
  devLoginEnabled: boolean;
  pendingIdentity: PendingIdentity | null;
}
export interface SessionInfo {
  member: Member;
  workspace: Workspace;
  config: AppConfig;
  csrfToken: string;
  expiresAt: string;
}

export interface InvitationView {
  id: string;
  email: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  resolvedAt: string | null;
}
/** The token is only ever returned here, once. */
export interface CreatedInvitation {
  invitation: InvitationView;
  link: string;
}
export interface InvitationPreview {
  workspaceName: string;
  email: string;
  invitedByName: string;
  expiresAt: string;
}
export interface TeamStats {
  activeUsers: number;
  maxUsers: number;
  pendingInvitations: number;
  seatsAvailable: number;
  members: {
    memberId: string;
    openIssues: number;
    inProgress: number;
    completedLast30Days: number;
    openEstimateMinutes: number;
    loggedThisWeek: number;
    weeklyCapacityMinutes: number;
  }[];
}

export interface ProjectView extends Project {
  stats: { total: number; done: number; inProgress: number; overdue: number };
  activeSprintId: string | null;
}

/** Work directly below an issue: the issues of an epic, or the subtasks of any other issue. */
export interface ChildProgress {
  total: number;
  done: number;
  points: number;
  donePoints: number;
}
export type EpicRef = Pick<Issue, 'id' | 'key' | 'title'>;

/** An issue without its long-form documents, plus the counters used by lists and boards. */
export interface IssueSummary extends Omit<Issue, 'description' | 'acceptanceCriteria' | 'links'> {
  commentCount: number;
  attachmentCount: number;
  progress: ChildProgress;
  /** The epic it belongs to. Subtasks take it from their parent. */
  epic: EpicRef | null;
  loggedMinutes: number;
  blocked: boolean;
}
export interface IssueRef {
  id: string;
  key: string;
  title: string;
  type: IssueType;
  status: IssueStatus;
  priority: Priority;
  assigneeId: string | null;
}
export interface IssueRelation {
  linkId: string;
  type: LinkType;
  direction: 'OUTWARD' | 'INWARD';
  issue: IssueRef;
}
export interface IssueDetail extends Issue {
  parent: IssueRef | null;
  children: IssueRef[];
  relations: IssueRelation[];
  attachments: Attachment[];
  progress: ChildProgress;
  epic: EpicRef | null;
  commentCount: number;
  loggedMinutes: number;
}

export interface EmailSettings {
  /** Whether this server can send email at all. */
  available: boolean;
  address: string;
  topics: EmailTopic[];
}

export interface TrashItem {
  id: string;
  issue: IssueRef;
  projectId: string;
  reporterId: string;
  deletedAt: string;
  deletedBy: string;
  /** After this moment the issue is removed for good. */
  expiresAt: string;
  subtasks: number;
  comments: number;
  attachments: number;
}
/** An issue that was left as it is, and why. */
export interface SkippedIssue {
  issueId: string;
  /** Null when it no longer exists. */
  key: string | null;
  reason: string;
}
export interface BulkUpdateResult {
  changed: number;
  skipped: SkippedIssue[];
}
export interface BulkDeleteResult {
  /** In the order in which they can be restored. */
  deleted: TrashItem[];
  skipped: SkippedIssue[];
}
export interface RestoredMany {
  restored: RestoredIssue[];
  skipped: SkippedIssue[];
}
export interface RestoredIssue {
  issue: IssueRef;
  /** What could not be brought back exactly as it was. */
  notes: string[];
}

export interface SprintView extends Sprint {
  totals: { issues: number; done: number; points: number; donePoints: number; estimateMinutes: number };
}

export interface CountBy<K extends string = string> {
  key: K;
  count: number;
}
export interface WorkloadRow {
  memberId: string | null;
  byStatus: Record<IssueStatus, number>;
  open: number;
  estimateMinutes: number;
}
export interface PersonalDashboard {
  counts: { open: number; inProgress: number; overdue: number; completedThisWeek: number };
  assigned: IssueSummary[];
  upcoming: IssueSummary[];
  loggedThisWeek: number;
  recentActivity: ActivityEvent[];
}
export interface TeamDashboard {
  totals: {
    projects: number;
    issues: number;
    open: number;
    inProgress: number;
    completed: number;
    overdue: number;
  };
  byPriority: CountBy<Priority>[];
  byStatus: CountBy<IssueStatus>[];
  workload: WorkloadRow[];
  activeSprints: SprintView[];
  upcoming: IssueSummary[];
  recentActivity: ActivityEvent[];
}

export interface CalendarItem {
  id: string;
  kind: 'ISSUE_DUE' | 'SPRINT' | 'PROJECT_END';
  title: string;
  date: string;
  endDate: string | null;
  projectId: string;
  link: string;
  overdue: boolean;
  done: boolean;
  issueKey: string | null;
}

export interface VelocityPoint {
  sprintId: string;
  name: string;
  completedAt: string;
  committedPoints: number;
  completedPoints: number;
  committedIssues: number;
  completedIssues: number;
}
export interface BurndownReport {
  sprintId: string;
  points: BurndownPoint[];
  issues: BurndownPoint[];
}
export interface TimeReport {
  totalMinutes: number;
  byMember: { memberId: string; minutes: number }[];
  byProject: { projectId: string; minutes: number }[];
  byDay: { date: string; minutes: number }[];
}
export interface ProjectProgressRow {
  projectId: string;
  total: number;
  done: number;
  overdue: number;
  estimateMinutes: number;
  loggedMinutes: number;
}
export interface ReportsBundle {
  from: string;
  to: string;
  projects: ProjectProgressRow[];
  byStatus: CountBy<IssueStatus>[];
  byPriority: CountBy<Priority>[];
  byAssignee: WorkloadRow[];
  throughput: { weekStart: string; created: number; completed: number }[];
  completion: { created: number; completed: number; rate: number; averageCycleDays: number | null };
  overdue: IssueSummary[];
  velocity: VelocityPoint[];
  time: TimeReport;
}
export const CSV_REPORTS = ['projects', 'issues', 'workload', 'overdue', 'velocity', 'time'] as const;
export type CsvReport = (typeof CSV_REPORTS)[number];

export interface WorklogView extends Worklog {
  issueKey: string;
  issueTitle: string;
}

export interface NotificationList {
  items: Notification[];
  unread: number;
}

export interface SearchResult {
  kind: 'PROJECT' | 'ISSUE' | 'COMMENT' | 'MEMBER';
  id: string;
  title: string;
  subtitle: string;
  link: string;
  issue: IssueRef | null;
}

export interface StorageStatus {
  driver: 'google-drive' | 'local-disk' | 'memory';
  state: 'STARTING' | 'READY' | 'DEGRADED';
  connected: boolean;
  account: string | null;
  quota: { usedBytes: number; limitBytes: number | null } | null;
  message: string | null;
  queueDepth: number;
  pendingOperations: number;
  lastWriteAt: string | null;
  lastSnapshotAt: string | null;
  startedAt: string | null;
  records: Record<string, number>;
  recoveryLog: RecoveryLogEntry[];
}

export interface ResetResult {
  /** False when some files are still there. They are deleted as soon as the storage answers again. */
  complete: boolean;
  /** Needed to set up the next workspace. */
  setupCode: string;
}

export const BACKUP_KINDS = ['MANUAL', 'DAILY', 'PRE_RESTORE'] as const;
export type BackupKind = (typeof BACKUP_KINDS)[number];
export interface BackupMeta {
  id: string;
  kind: BackupKind;
  workspaceId: string;
  workspaceName: string;
  schemaVersion: number;
  createdAt: string;
  createdBy: string | null;
  counts: Record<string, number>;
  checksums: Record<string, string>;
  checksum: string;
}
export interface BackupListItem {
  id: string;
  kind: BackupKind;
  createdAt: string;
  sizeBytes: number;
}
/** State of the copy that is kept outside the storage account. */
export interface BackupCopyStatus {
  /** Null when no second copy is set up. */
  folder: string | null;
  backups: number;
  /** When the newest backup in the folder was made. */
  newest: string | null;
  running: boolean;
  error: string | null;
}
export interface ImportedBackup extends BackupListItem {
  /** Attached files that were missing in storage and are back now. */
  filesAdded: number;
}
export interface RestorePreview {
  valid: boolean;
  /** Reasons the backup cannot be restored. */
  problems: string[];
  /** Things to know before restoring. */
  warnings: string[];
  meta: BackupMeta | null;
  changes: { collection: string; added: number; changed: number; removed: number; unchanged: number }[];
}
