import { useNavigate, useParams } from 'react-router';
import { Page } from '@/app/page';
import { ErrorState, SkeletonRows } from '@/components/ui/surface';
import { useProject } from '@/features/projects/api';
import { ApiError } from '@/lib/api';
import { useIssue } from './api';
import { IssueNotFound, IssueView } from './issue-view';

export function Component() {
  const key = useParams().key!;
  const navigate = useNavigate();
  const { data: issue, error, refetch } = useIssue(key);
  const { data: project } = useProject(issue?.projectId);
  const home = project ? `/projects/${project.key}` : '/projects';
  return (
    <Page
      title={issue ? issue.key : key.toUpperCase()}
      crumbs={[
        { label: 'Projects', to: '/projects' },
        ...(project ? [{ label: project.name, to: `/projects/${project.key}?tab=issues` }] : []),
      ]}
      width="bare"
    >
      {issue ? (
        <div className="mx-auto h-full w-full max-w-6xl bg-surface lg:border-x lg:border-line">
          <IssueView issue={issue} onDeleted={() => void navigate(home)} />
        </div>
      ) : error instanceof ApiError && error.status === 404 ? (
        <IssueNotFound issueKey={key} />
      ) : error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : (
        <SkeletonRows rows={8} />
      )}
    </Page>
  );
}
