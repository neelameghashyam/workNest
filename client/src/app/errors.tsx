import { Compass } from 'lucide-react';
import { Link, useRouteError } from 'react-router';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/surface';

export function NotFound({ what = 'page' }: { what?: string }) {
  return (
    <EmptyState
      icon={Compass}
      title={`This ${what} does not exist`}
      action={
        <Button asChild>
          <Link to="/">Go to the dashboard</Link>
        </Button>
      }
    >
      It may have been moved or deleted.
    </EmptyState>
  );
}

export function RouteError() {
  const error = useRouteError();
  // After a new release the old page files are gone. Reloading fetches the current ones.
  const outdated = error instanceof Error && /dynamically imported module|module script/i.test(error.message);
  return (
    <div role="alert" className="py-16">
      <EmptyState
        title={outdated ? 'Worknest was updated' : 'This page ran into a problem'}
        action={
          <Button variant="primary" onClick={() => window.location.reload()}>
            Reload
          </Button>
        }
      >
        {outdated ? 'Reload to get the latest version.' : 'Your data is safe. Reload to continue.'}
      </EmptyState>
    </div>
  );
}
