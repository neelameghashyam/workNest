import { FolderKanban } from 'lucide-react';
import { Link } from 'react-router';
import { Page } from '@/app/page';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ui/surface';

/** Stands in for a project page until there is a project to show. */
export function NoProject({
  title,
  loading,
  error,
  onRetry,
}: {
  title: string;
  loading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  return (
    <Page title={title}>
      {error ? (
        <ErrorState error={error} onRetry={onRetry} />
      ) : loading ? (
        <SkeletonRows rows={6} />
      ) : (
        <EmptyState
          icon={FolderKanban}
          title="There is no project yet"
          action={
            <Button variant="primary" asChild>
              <Link to="/projects?new=1">New project</Link>
            </Button>
          }
        >
          Create a project first. Its board, backlog and sprints appear here.
        </EmptyState>
      )}
    </Page>
  );
}
