import { MemberAvatar } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Badge, Panel } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { setTheme, useTheme, type Theme } from '@/lib/theme';
import { useLogoutEverywhere } from './api';

const THEMES: { value: Theme; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Match system' },
];

export function AccountSection() {
  const { member, isOwner } = useSession();
  const theme = useTheme();
  const logout = useLogoutEverywhere();
  return (
    <>
      <Panel title="You">
        <div className="flex items-center gap-3 px-4 py-4">
          <MemberAvatar id={member.id} size="lg" tip={false} />
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">{member.name}</p>
            <p className="truncate text-ink-2">{member.email}</p>
          </div>
          <Badge>{isOwner ? 'Owner' : 'Member'}</Badge>
        </div>
        <p className="border-t border-line px-4 py-3 text-sm text-ink-2">
          Your name and picture come from your Google account and are updated when you sign in.
        </p>
      </Panel>
      <Panel title="Appearance">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <p className="text-sm text-ink-2">Applies to this browser only.</p>
          <Segmented label="Theme" value={theme} onChange={setTheme} options={THEMES} />
        </div>
      </Panel>
      <Panel title="Sessions">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <p className="max-w-prose text-sm text-ink-2">
            If you used a device that is not yours, end every session and sign in again here.
          </p>
          <ConfirmDialog
            trigger={<Button>Sign out everywhere</Button>}
            title="Sign out on all devices?"
            description="This browser is signed out too. Nothing you saved is affected."
            action="Sign out everywhere"
            tone="primary"
            onConfirm={() => logout.mutateAsync()}
          />
        </div>
      </Panel>
    </>
  );
}
