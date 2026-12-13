import {
  todayIn,
  type AppConfig,
  type IssueStatus,
  type MemberRecord,
  type Workspace,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import type { ReadStore, Transaction } from '../../integrations/storage/transaction';
import { AppError, badRequest } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';

const notInitialized = () => new AppError(409, 'NOT_INITIALIZED', 'This workspace has not been set up yet');

export function getWorkspace(store: ReadStore): Workspace {
  const workspace = store.system('workspace');
  if (!workspace) throw notInitialized();
  return workspace;
}
export function getConfig(store: ReadStore): AppConfig {
  const config = store.system('app-config');
  if (!config) throw notInitialized();
  return config;
}

/** Today's date in the workspace's time zone. */
export const workspaceToday = (store: ReadStore, now: Date) => todayIn(getWorkspace(store).timezone, now);

const describe = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

type Patch<T> = { [K in keyof T]?: T[K] | undefined };

/** Merges the defined keys of `patch` and reports what actually changed. */
function merge<T extends object>(current: T, patch: Patch<T>) {
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;
  const next: T = { ...current, ...defined };
  const changes = (Object.keys(defined) as (keyof T & string)[])
    .filter((k) => JSON.stringify(next[k]) !== JSON.stringify(current[k]))
    .map((k) => ({ field: k, from: describe(current[k]), to: describe(next[k]) }));
  return { next, changes };
}

const MAX_LABELS = 100;
/** Labels typed on an issue join the workspace list, so they can be picked and filtered everywhere. */
export function rememberLabels(tx: Transaction, labels: readonly string[]): void {
  const config = getConfig(tx);
  const added = labels.filter((l) => !config.labels.includes(l));
  if (added.length && config.labels.length + added.length <= MAX_LABELS)
    tx.putSystem('app-config', { ...config, labels: [...config.labels, ...added].sort() });
}

export function updateWorkspace(
  ctx: AppContext,
  actor: MemberRecord,
  patch: Patch<Pick<Workspace, 'name' | 'timezone' | 'weekStartsOn'>>,
): Promise<Workspace> {
  return ctx.storage.transact('update workspace', (tx) => {
    const current = getWorkspace(tx);
    const { next, changes } = merge<Workspace>(current, patch);
    if (!changes.length) return current;
    recordActivity(tx, {
      actorId: actor.id,
      type: 'WORKSPACE_UPDATED',
      summary: 'updated the workspace',
      changes,
    });
    return tx.putSystem('workspace', { ...next, updatedAt: tx.now });
  });
}

export function updateConfig(
  ctx: AppContext,
  actor: MemberRecord,
  patch: Patch<AppConfig>,
): Promise<AppConfig> {
  return ctx.storage.transact('update settings', (tx) => {
    const current = getConfig(tx);
    const { next, changes } = merge(current, patch);
    if (!changes.length) return current;
    for (const [from, targets] of Object.entries(next.transitions ?? {}))
      if (!targets.length)
        throw badRequest(`"${next.statusLabels[from as IssueStatus]}" needs at least one next status`);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'CONFIG_UPDATED',
      summary: 'updated workspace settings',
      changes,
    });
    return tx.putSystem('app-config', next);
  });
}
