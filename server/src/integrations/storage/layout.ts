import {
  COLLECTIONS,
  RECORD_SCHEMAS,
  SYSTEM_SCHEMAS,
  type CollectionName,
  type SystemName,
} from '@worknest/shared';
import type { z } from 'zod';

/** `system` holds the singletons; every other name is an ordinary collection. */
export type StoreName = CollectionName | 'system';

export const COLLECTION_FOLDERS: Record<CollectionName, string> = {
  members: 'members',
  invitations: 'invitations',
  projects: 'projects',
  issues: 'issues',
  sprints: 'sprints',
  comments: 'comments',
  worklogs: 'worklogs',
  activity: 'activity',
  notifications: 'notifications',
  attachments: 'attachments/records',
  trash: 'trash',
  sessions: 'system/sessions',
  recoveryLog: 'system/recovery-log',
};
export const JOURNAL_FOLDER = 'system/journal';
export const INDEX_FOLDER = 'indexes';
export const ATTACHMENT_FILES = 'attachments/files';
export const BACKUP_FOLDERS = { daily: 'backups/daily', manual: 'backups/manual' } as const;

/** Parents come before their children. */
export const ALL_FOLDERS = [
  'system',
  'attachments',
  'backups',
  ...Object.values(COLLECTION_FOLDERS),
  JOURNAL_FOLDER,
  INDEX_FOLDER,
  ATTACHMENT_FILES,
  ...Object.values(BACKUP_FOLDERS),
];
export const STORES: StoreName[] = ['system', ...COLLECTIONS];
export const folderOf = (store: StoreName) => (store === 'system' ? 'system' : COLLECTION_FOLDERS[store]);

export function schemaFor(store: StoreName, id: string): z.ZodType | undefined {
  if (store !== 'system') return RECORD_SCHEMAS[store];
  return Object.hasOwn(SYSTEM_SCHEMAS, id) ? SYSTEM_SCHEMAS[id as SystemName] : undefined;
}

/** What each JSON file contains. `seq` orders writes, which makes replaying the journal safe. */
export interface Envelope {
  schemaVersion: number;
  store: StoreName;
  id: string;
  seq: number;
  savedAt: string;
  data: unknown;
}
export interface JournalOp {
  store: StoreName;
  id: string;
  fileId: string;
  kind: 'put' | 'delete';
  data?: unknown;
}
export interface JournalEntry {
  seq: number;
  label: string;
  at: string;
  ops: JournalOp[];
}
export interface IndexSnapshot {
  schemaVersion: number;
  builtAt: string;
  entries: { fileId: string; revision: string; seq: number; id: string; data: unknown }[];
}
