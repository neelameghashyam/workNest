import type { ComponentType } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { Notice } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { cn } from '@/lib/utils';
import { AccountSection } from './account-section';
import { DataSection } from './data-section';
import { GeneralSection } from './general-section';
import { IssuesSection } from './issues-section';
import { NotificationsSection } from './notifications-section';
import { TeamSection } from './team-section';
import { WorkflowSection } from './workflow-section';

interface Section {
  id: string;
  label: string;
  content: ComponentType;
  ownerOnly?: boolean;
  /** Everyone changes these for themselves. */
  personal?: boolean;
}
const SECTIONS: Section[] = [
  { id: 'account', label: 'Your account', content: AccountSection, personal: true },
  { id: 'notifications', label: 'Notifications', content: NotificationsSection, personal: true },
  { id: 'general', label: 'Workspace', content: GeneralSection },
  { id: 'workflow', label: 'Workflow', content: WorkflowSection },
  { id: 'issues', label: 'Types and labels', content: IssuesSection },
  { id: 'team', label: 'Team', content: TeamSection },
  { id: 'data', label: 'Data and backups', content: DataSection, ownerOnly: true },
];

export function Component() {
  const { isOwner } = useSession();
  const [params] = useSearchParams();
  const sections = SECTIONS.filter((s) => isOwner || !s.ownerOnly);
  const section = sections.find((s) => s.id === params.get('section')) ?? sections[0]!;
  return (
    <Page title="Settings">
      <div className="grid items-start gap-5 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-8">
        <nav aria-label="Settings" className="-mx-1 scrollbar-none overflow-x-auto md:mx-0">
          <ul className="flex gap-px px-1 md:flex-col md:px-0">
            {sections.map((s) => (
              <li key={s.id}>
                <Link
                  to={`?section=${s.id}`}
                  replace
                  aria-current={s === section ? 'page' : undefined}
                  className={cn(
                    'flex h-8 items-center rounded-md px-2.5 text-sm whitespace-nowrap text-ink-2 hover:bg-line/60 hover:text-ink',
                    s === section && 'bg-line/70 font-medium text-ink',
                  )}
                >
                  {s.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex max-w-3xl min-w-0 flex-col gap-5">
          {!isOwner && !section.personal && (
            <Notice>Only the workspace owner can change these settings.</Notice>
          )}
          <section.content key={section.id} />
        </div>
      </div>
    </Page>
  );
}
