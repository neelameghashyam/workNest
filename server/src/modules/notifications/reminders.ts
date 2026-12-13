import { addDays, shortDate } from '@worknest/shared';
import type { AppContext } from '../../context';
import { getConfig, workspaceToday } from '../settings/settings.service';
import { issueLink, notify } from './notifications.service';

/** Reminds assignees of work that is due soon or just became overdue. Safe to run as often as needed. */
export function sendDueReminders(ctx: AppContext): Promise<number> {
  return ctx.storage.transact('due date reminders', (tx) => {
    const today = workspaceToday(tx, ctx.clock());
    const soon = addDays(today, getConfig(tx).dueReminderDays);
    // Old deadlines are skipped so a long outage does not end in a flood of notifications.
    const oldest = addDays(today, -7);
    const archived = new Set(
      tx
        .all('projects')
        .filter((p) => p.status === 'ARCHIVED')
        .map((p) => p.id),
    );
    let sent = 0;
    for (const issue of tx.all('issues')) {
      const { dueDate } = issue;
      if (!dueDate || issue.status === 'DONE' || !issue.assigneeId || archived.has(issue.projectId)) continue;
      if (dueDate > soon || dueDate < oldest) continue;
      const overdue = dueDate < today;
      sent += notify(tx, [issue.assigneeId], {
        type: overdue ? 'OVERDUE' : 'DUE_SOON',
        title: overdue
          ? `${issue.key} is overdue`
          : `${issue.key} is due ${dueDate === today ? 'today' : dueDate === addDays(today, 1) ? 'tomorrow' : `on ${shortDate(dueDate)}`}`,
        detail: issue.title,
        link: issueLink(issue),
        issueId: issue.id,
        actorId: null,
        dedupeId: `${overdue ? 'late' : 'due'}_${issue.id}_${dueDate}`,
      });
    }
    return sent;
  });
}
