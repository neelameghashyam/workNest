import {
  DEFAULT_EMAIL_TOPICS,
  EMAIL_TOPICS,
  type EmailSettings,
  type EmailTopic,
  type MemberRecord,
  type Notification,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import { MailError, type Mail } from '../../integrations/mail/mailer';
import { AppError, conflict } from '../../lib/errors';
import { getWorkspace } from '../settings/settings.service';

const MINUTE = 60_000;
/** Leaves a moment to see it in Worknest first. */
const MIN_AGE = MINUTE;
/** Anything older was missed because email was off or the mail server was down, and is no longer news. */
const MAX_AGE = 24 * 60 * MINUTE;
const MAX_PAUSE = 60 * MINUTE;
const LISTED = 30;

const topicsOf = (member: MemberRecord): readonly EmailTopic[] => member.emailTopics ?? DEFAULT_EMAIL_TOPICS;

export const emailSettings = (ctx: AppContext, member: MemberRecord): EmailSettings => ({
  available: ctx.mailer !== null,
  address: member.email,
  topics: [...topicsOf(member)],
});

export function updateEmailTopics(
  ctx: AppContext,
  actor: MemberRecord,
  topics: EmailTopic[],
): Promise<EmailSettings> {
  return ctx.storage.transact('change email settings', (tx) => {
    const member = tx.put('members', {
      ...tx.get('members', actor.id)!,
      emailTopics: [...new Set(topics)].sort(),
    });
    return emailSettings(ctx, member);
  });
}

// ── Messages ───────────────────────────────────────────────────────────────

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

interface Content {
  workspace: string;
  intro: string;
  items: { title: string; detail: string; link: string }[];
  more: number;
  appUrl: string;
}
function render({ workspace, intro, items, more, appUrl }: Content): Pick<Mail, 'text' | 'html'> {
  const settings = `${appUrl}/settings?section=notifications`;
  const rest = more > 0 ? `And ${more} more in Worknest.` : '';
  const text = [
    intro,
    ...items.map((i) => [i.title, i.detail, `${appUrl}${i.link}`].filter(Boolean).join('\n')),
    rest,
    `Choose what you get by email: ${settings}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const row = (i: Content['items'][number]) =>
    `<tr><td style="padding:12px 0;border-top:1px solid #e3e6e5"><a href="${escape(appUrl + i.link)}" style="color:#115e63;font-weight:600;text-decoration:none">${escape(i.title)}</a>${
      i.detail ? `<div style="color:#4a5654;margin-top:2px">${escape(i.detail)}</div>` : ''
    }</td></tr>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 16px;background:#f5f7f6">
<table role="presentation" align="center" width="100%" style="max-width:560px;border-collapse:collapse;background:#ffffff;font:15px/1.5 -apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#17211f">
<tr><td style="padding:20px 24px"><div style="font-weight:600">${escape(workspace)}</div>
<p style="margin:8px 0 16px">${escape(intro)}</p>
<table role="presentation" width="100%" style="border-collapse:collapse">${items.map(row).join('')}</table>
${rest ? `<p>${rest}</p>` : ''}
<p style="margin:16px 0 0;padding-top:12px;border-top:1px solid #e3e6e5;font-size:13px;color:#5d6966">Sent by Worknest. <a href="${escape(settings)}" style="color:#5d6966">Choose what you get by email</a></p>
</td></tr></table></body></html>`;
  return { text, html };
}

function digest(ctx: AppContext, member: MemberRecord, news: Notification[]): Mail {
  const { name } = getWorkspace(ctx.storage);
  const only = news.length === 1 ? news[0]! : null;
  return {
    to: member.email,
    subject: only
      ? `${only.title}${only.detail && only.issueId ? `: ${only.detail}` : ''}`
      : `${news.length} updates in ${name}`,
    ...render({
      workspace: name,
      intro: only
        ? `Hello ${member.name}, there is one update for you.`
        : `Hello ${member.name}, there are ${news.length} updates for you.`,
      items: news.slice(0, LISTED),
      more: news.length - LISTED,
      appUrl: ctx.env.appUrl,
    }),
  };
}

// ── Sending ────────────────────────────────────────────────────────────────

export async function sendTestEmail(ctx: AppContext, member: MemberRecord): Promise<void> {
  if (!ctx.mailer) throw conflict('Email is not set up on this server', 'EMAIL_OFF');
  const { name } = getWorkspace(ctx.storage);
  try {
    await ctx.mailer.send({
      to: member.email,
      subject: `Test email from ${name}`,
      ...render({
        workspace: name,
        intro: 'Email works. Notifications from Worknest will look like this one.',
        items: [{ title: 'Open Worknest', detail: 'This link leads to your inbox.', link: '/notifications' }],
        more: 0,
        appUrl: ctx.env.appUrl,
      }),
    });
  } catch (error) {
    if (error instanceof MailError) throw new AppError(502, 'EMAIL_FAILED', error.message);
    throw error;
  }
}

/**
 * Returns a job that sends everyone one email about what they have not read yet. What was sent is marked
 * right after the mail server accepted it, so after a crash in between at most one email is repeated.
 */
export function createEmailJob(): (ctx: AppContext) => Promise<number> {
  const pauses = new Map<string, { failures: number; until: number }>();
  const fail = (key: string, now: number) => {
    const failures = (pauses.get(key)?.failures ?? 0) + 1;
    pauses.set(key, { failures, until: now + Math.min(MAX_PAUSE, 2 ** failures * MINUTE) });
  };
  const SERVER = 'server';

  return async (ctx) => {
    const { mailer, storage } = ctx;
    const now = ctx.clock().getTime();
    const paused = (key: string) => (pauses.get(key)?.until ?? 0) > now;
    if (!mailer || paused(SERVER)) return 0;
    let sent = 0;
    for (const { id } of storage.all('members')) {
      // Looked up again for everyone, because sending to the previous person took time.
      const member = storage.get('members', id);
      if (member?.status !== 'ACTIVE' || paused(id)) continue;
      const wanted = new Set<string>(topicsOf(member).flatMap((topic) => EMAIL_TOPICS[topic]));
      const news = (storage.get('notifications', id)?.items ?? [])
        .filter((n) => {
          const age = now - Date.parse(n.createdAt);
          return !n.readAt && !n.mailedAt && wanted.has(n.type) && age >= MIN_AGE && age <= MAX_AGE;
        })
        .reverse();
      if (!news.length) continue;
      try {
        await mailer.send(digest(ctx, member, news));
      } catch (error) {
        if (!(error instanceof MailError)) throw error;
        ctx.logger.warn({ memberId: id, reason: error.message }, 'email not sent, will try again');
        fail(error.scope === 'server' ? SERVER : id, now);
        if (error.scope === 'server') return sent;
        continue;
      }
      pauses.delete(SERVER);
      pauses.delete(id);
      sent++;
      const ids = new Set(news.map((n) => n.id));
      await storage.transact('mark as emailed', (tx) => {
        const inbox = tx.get('notifications', id);
        if (!inbox) return;
        const items = inbox.items.map((n) => (ids.has(n.id) ? { ...n, mailedAt: tx.now } : n));
        tx.put('notifications', { id, items });
      });
    }
    return sent;
  };
}
