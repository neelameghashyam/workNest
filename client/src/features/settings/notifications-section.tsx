import type { EmailSettings, EmailTopic } from '@worknest/shared';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { ErrorState, Notice, Panel, SkeletonRows } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { useEmailSettings, useSendTestEmail, useUpdateEmailTopics } from './api';
import { SettingRow } from './section';

const TOPICS: { topic: EmailTopic; label: string; hint: string }[] = [
  { topic: 'assigned', label: 'Assigned to you', hint: 'Someone gives you an issue.' },
  { topic: 'mentions', label: 'Mentions', hint: 'Someone writes your name in a text or comment.' },
  { topic: 'due', label: 'Due dates', hint: 'Your work is due soon or overdue.' },
  { topic: 'comments', label: 'Comments', hint: 'New comments on your issues.' },
  { topic: 'status', label: 'Status changes', hint: 'Your issues move to another status.' },
  { topic: 'sprints', label: 'Sprints', hint: 'A sprint starts or is completed.' },
  { topic: 'team', label: 'New members', hint: 'Someone joins the team.' },
];

function Topics({ settings }: { settings: EmailSettings }) {
  const update = useUpdateEmailTopics();
  const toggle = (topic: EmailTopic, on: boolean) =>
    update.mutate(on ? [...settings.topics, topic] : settings.topics.filter((t) => t !== topic));
  return (
    <div className="flex flex-col gap-4 px-4 py-4">
      <p className="max-w-prose text-sm text-ink-2">
        Everything is always in your inbox in Worknest. What you have not read there after a moment is also
        sent to {settings.address}, several updates together in one email.
      </p>
      {TOPICS.map(({ topic, label, hint }) => (
        <SettingRow key={topic} id={`email-${topic}`} label={label} hint={hint}>
          <Switch
            id={`email-${topic}`}
            aria-describedby={`email-${topic}-hint`}
            checked={settings.topics.includes(topic)}
            onCheckedChange={(on) => toggle(topic, on)}
          />
        </SettingRow>
      ))}
    </div>
  );
}

/** What a person gets by email. Changes are saved one by one, because each stands on its own. */
export function NotificationsSection() {
  const { isOwner } = useSession();
  const { data, error, refetch } = useEmailSettings();
  const test = useSendTestEmail();
  return (
    <>
      {data && !data.available && (
        <Notice>
          {isOwner
            ? 'This server cannot send email yet. Add a mail account to the server settings (SMTP_HOST and the lines after it) and restart it.'
            : 'This server does not send email yet. Your choices are kept for when it does.'}
        </Notice>
      )}
      <Panel title="Email">
        {error ? (
          <ErrorState error={error} onRetry={() => void refetch()} />
        ) : data ? (
          <Topics settings={data} />
        ) : (
          <SkeletonRows rows={7} />
        )}
      </Panel>
      {isOwner && data?.available && (
        <Panel title="Test">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
            <p className="max-w-prose text-sm text-ink-2">Sends one email to {data.address}.</p>
            <Button loading={test.isPending} onClick={() => test.mutate()}>
              Send a test email
            </Button>
          </div>
        </Panel>
      )}
    </>
  );
}
