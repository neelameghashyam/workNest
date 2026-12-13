import type { ActivityEvent, ActivityType, FieldChange, Issue } from '@worknest/shared';
import type { DriveStorageService } from '../../integrations/storage/drive-storage-service';
import type { Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';

interface NewEvent {
  actorId: string;
  type: ActivityType;
  summary: string;
  issue?: Pick<Issue, 'id' | 'key' | 'projectId'>;
  projectId?: string;
  changes?: FieldChange[];
}

/** Appends an audit event in the same operation as the change it describes. Events are never edited. */
export function recordActivity(tx: Transaction, event: NewEvent): void {
  const day = tx.now.slice(0, 10);
  const segment = tx.get('activity', day);
  const entry: ActivityEvent = {
    id: newId('evt'),
    at: tx.now,
    actorId: event.actorId,
    type: event.type,
    summary: event.summary,
    projectId: event.issue?.projectId ?? event.projectId ?? null,
    issueId: event.issue?.id ?? null,
    issueKey: event.issue?.key ?? null,
    changes: event.changes ?? [],
  };
  tx.put('activity', { id: day, events: [...(segment?.events ?? []), entry] });
}

export interface ActivityFilter {
  projectId?: string | undefined;
  issueId?: string | undefined;
  actorId?: string | undefined;
  before?: string | undefined;
  limit: number;
}

/** Newest first. Events sharing the last timestamp stay together, so paging by time never skips one. */
export function listActivity(storage: DriveStorageService, filter: ActivityFilter): ActivityEvent[] {
  const result: ActivityEvent[] = [];
  const segments = storage.all('activity').sort((a, b) => b.id.localeCompare(a.id));
  for (const segment of segments) {
    if (filter.before && segment.id > filter.before.slice(0, 10)) continue;
    for (let i = segment.events.length - 1; i >= 0; i--) {
      const event = segment.events[i]!;
      if (filter.before && event.at >= filter.before) continue;
      if (filter.projectId && event.projectId !== filter.projectId) continue;
      if (filter.issueId && event.issueId !== filter.issueId) continue;
      if (filter.actorId && event.actorId !== filter.actorId) continue;
      if (result.length >= filter.limit && result.at(-1)!.at !== event.at) return result;
      result.push(event);
    }
  }
  return result;
}
