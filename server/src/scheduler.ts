import type { AppContext } from './context';
import { runDailyBackup, updateSecondCopy } from './modules/backups/backups.service';
import { purgeExpiredTrash } from './modules/issues/trash.service';
import { createEmailJob } from './modules/notifications/email.service';
import { sendDueReminders } from './modules/notifications/reminders';

const MINUTE = 60_000;
type Job = readonly [name: string, run: (ctx: AppContext) => Promise<unknown>];

/** Runs jobs one after another, now and then. A round that takes longer than the interval is not doubled. */
function every(ctx: AppContext, intervalMs: number, jobs: readonly Job[]): () => void {
  let running = false;
  const tick = async () => {
    if (running || !ctx.storage.system('workspace')) return;
    running = true;
    for (const [name, run] of jobs) {
      try {
        await run(ctx);
      } catch (error) {
        ctx.logger.error({ err: error, job: name }, 'scheduled job failed');
      }
    }
    running = false;
  };
  const first = setTimeout(() => void tick(), 10_000);
  const timer = setInterval(() => void tick(), intervalMs);
  first.unref();
  timer.unref();
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}

/** Runs the periodic jobs. Each one checks for itself whether there is anything to do. */
export function startScheduler(ctx: AppContext): () => void {
  const stops = [
    every(ctx, 30 * MINUTE, [
      ['daily backup', runDailyBackup],
      ['second backup copy', updateSecondCopy],
      ['due date reminders', sendDueReminders],
      ['trash', purgeExpiredTrash],
    ]),
    every(ctx, 2 * MINUTE, [['email', createEmailJob()]]),
  ];
  return () => stops.forEach((stop) => stop());
}
