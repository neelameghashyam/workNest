import type { AppContext } from './context';
import { runDailyBackup, updateSecondCopy } from './modules/backups/backups.service';
import { purgeExpiredTrash } from './modules/issues/trash.service';
import { sendDueReminders } from './modules/notifications/reminders';

const INTERVAL_MS = 30 * 60_000;

/** Runs the periodic jobs. Each one checks for itself whether there is anything to do. */
export function startScheduler(ctx: AppContext): () => void {
  let running = false;
  const tick = async () => {
    if (running || !ctx.storage.system('workspace')) return;
    running = true;
    for (const [name, job] of [
      ['daily backup', runDailyBackup],
      ['second backup copy', updateSecondCopy],
      ['due date reminders', sendDueReminders],
      ['trash', purgeExpiredTrash],
    ] as const) {
      try {
        await job(ctx);
      } catch (error) {
        ctx.logger.error({ err: error, job: name }, 'scheduled job failed');
      }
    }
    running = false;
  };
  const first = setTimeout(() => void tick(), 10_000);
  const timer = setInterval(() => void tick(), INTERVAL_MS);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
