import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/controls';
import { Badge, Panel } from '@/components/ui/surface';
import { useConfig } from '@/features/auth/session';
import { csvHref } from '@/features/reports/api';
import { useStorageStatus } from '@/features/storage/api';
import { addDays } from '@worknest/shared';
import { useToday } from '@/components/common/due-date';
import { useUpdateConfig } from './api';
import { SettingRow, SettingsForm, useDraft } from './section';

/** Owner only: where the data lives and how to get it out. */
export function DataSection() {
  const { dailyBackups } = useConfig();
  const draft = useDraft({ dailyBackups });
  const save = useUpdateConfig();
  const today = useToday();
  const { data: status } = useStorageStatus(60_000);
  const healthy = status?.state === 'READY' && status.connected;
  return (
    <>
      <Panel
        title="Storage"
        actions={
          status && (
            <Badge tone={healthy ? 'ok' : 'danger'}>{healthy ? 'Connected' : 'Needs attention'}</Badge>
          )
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm">
          <p className="text-ink-2">
            {status
              ? status.driver === 'google-drive'
                ? `Everything is kept in the Google Drive of ${status.account ?? 'the connected account'}.`
                : 'This server keeps its data on its own disk instead of Google Drive.'
              : 'Checking the connection…'}
          </p>
          <Button asChild>
            <Link to="/storage">Storage details</Link>
          </Button>
        </div>
      </Panel>
      <SettingsForm
        title="Backups"
        dirty={draft.dirty}
        saving={save.isPending}
        onSave={() => save.mutate(draft.value, { onSuccess: draft.reset })}
        onDiscard={draft.reset}
      >
        <SettingRow
          id="daily-backups"
          label="Back up every day"
          hint="Daily backups are kept for two weeks. Backups made by hand stay until you delete them."
        >
          <Switch
            id="daily-backups"
            aria-describedby="daily-backups-hint"
            checked={draft.value.dailyBackups}
            onCheckedChange={(on) => draft.set({ dailyBackups: on })}
          />
        </SettingRow>
        <div>
          <Button asChild>
            <Link to="/backups">Create, download or restore</Link>
          </Button>
        </div>
      </SettingsForm>
      <Panel title="Export">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 text-sm">
          <p className="max-w-prose text-ink-2">
            Tables for a spreadsheet. A backup holds everything, these files hold what people usually need.
          </p>
          <div className="flex gap-2">
            <Button asChild>
              <a href={csvHref('issues', { from: addDays(today, -365), to: today })} download>
                Issues as CSV
              </a>
            </Button>
            <Button asChild>
              <a href={csvHref('time', { from: addDays(today, -365), to: today })} download>
                Time entries as CSV
              </a>
            </Button>
          </div>
        </div>
      </Panel>
    </>
  );
}
