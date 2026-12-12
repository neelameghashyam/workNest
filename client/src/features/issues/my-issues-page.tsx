import { CircleUser } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Page } from '@/app/page';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { EmptyState } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { IssueBrowser } from './issue-browser';

export function Component() {
  const { member } = useSession();
  const [params, setParams] = useSearchParams();
  const done = params.get('show') === 'done';
  return (
    <Page title="My issues" description="Everything assigned to you, across all projects.">
      <Tabs
        value={done ? 'done' : 'open'}
        onValueChange={(v) => setParams(v === 'done' ? { show: 'done' } : {})}
      >
        <TabsList>
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="done">Done</TabsTrigger>
        </TabsList>
        <TabsContent value={done ? 'done' : 'open'} className="mt-5 flex flex-col gap-5">
          <IssueBrowser
            scope={{ assigneeId: [member.id], ...(done ? { status: ['DONE'] } : { open: true }) }}
            hide={done ? ['assignee', 'status'] : ['assignee']}
            empty={
              <EmptyState
                icon={CircleUser}
                title={done ? 'Nothing finished yet' : 'Nothing is assigned to you'}
              >
                {done
                  ? 'Issues you complete are listed here.'
                  : 'Issues show up here as soon as someone assigns them to you.'}
              </EmptyState>
            }
          />
        </TabsContent>
      </Tabs>
    </Page>
  );
}
