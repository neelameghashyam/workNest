import { todayIn } from '@worknest/shared';
import { Activity } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { useToday } from '@/components/common/due-date';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { EmptyState, ErrorState, Panel, SkeletonRows } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { ProjectFilter, useProjectFilter } from '@/features/projects/project-filter';
import { useMembers } from '@/features/team/api';
import { formatDue } from '@/lib/format';
import { ActivityList } from './activity-list';
import { useActivity } from './api';

export function Component() {
  const { workspace } = useSession();
  const { data: members = [] } = useMembers();
  const today = useToday();
  const filter = useProjectFilter();
  const [params, setParams] = useSearchParams();
  const person = members.find((m) => m.id === params.get('person'))?.id;
  const { data, error, refetch, hasNextPage, fetchNextPage, isFetchingNextPage } = useActivity({
    projectId: filter.projectId,
    actorId: person,
  });
  const days = data && [
    ...Map.groupBy(data.pages.flat(), (event) => todayIn(workspace.timezone, new Date(event.at))),
  ];
  return (
    <Page
      title="Activity"
      description="Who changed what, newest first. Entries cannot be edited or removed."
      actions={
        <>
          <Select
            aria-label="Person"
            className="w-44"
            value={person ?? 'all'}
            onChange={(next) =>
              setParams(
                (current) => {
                  if (next === 'all') current.delete('person');
                  else current.set('person', next);
                  return current;
                },
                { replace: true },
              )
            }
            options={[
              { value: 'all', label: 'Everyone' },
              ...members.map((m) => ({ value: m.id, label: m.name })),
            ]}
          />
          <ProjectFilter filter={filter} />
        </>
      }
    >
      {error && !data ? (
        <Panel>
          <ErrorState error={error} onRetry={() => void refetch()} />
        </Panel>
      ) : !days ? (
        <Panel>
          <SkeletonRows rows={8} />
        </Panel>
      ) : days.length === 0 ? (
        <Panel>
          <EmptyState icon={Activity} title="Nothing has happened here yet">
            Changes to projects, issues, sprints and the team are recorded as they are made.
          </EmptyState>
        </Panel>
      ) : (
        <Panel>
          {days.map(([day, events]) => (
            <section key={day} className="border-b border-line last:border-0">
              <h2 className="sticky top-0 border-b border-line bg-surface px-4 py-2 text-xs font-medium text-ink-3">
                {formatDue(day, today)}
              </h2>
              <ActivityList events={events} className="px-4 py-2" />
            </section>
          ))}
          {hasNextPage && (
            <div className="border-t border-line p-3 text-center">
              <Button loading={isFetchingNextPage} onClick={() => void fetchNextPage()}>
                Show older
              </Button>
            </div>
          )}
        </Panel>
      )}
    </Page>
  );
}
