import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { ErrorState, SkeletonRows } from '@/components/ui/surface';
import { ApiError } from '@/lib/api';
import { useIssue } from './api';
import { IssueNotFound, IssueView } from './issue-view';

function DrawerBody({ issueKey, onClose }: { issueKey: string; onClose: () => void }) {
  const { data, error, refetch } = useIssue(issueKey);
  if (data) return <IssueView issue={data} onClose={onClose} onDeleted={onClose} />;
  if (!error) return <SkeletonRows rows={8} className="p-6" />;
  return (
    <div>
      {error instanceof ApiError && error.status === 404 ? (
        <IssueNotFound issueKey={issueKey} />
      ) : (
        <ErrorState error={error} onRetry={() => void refetch()} />
      )}
      <div className="flex justify-center">
        <Button onClick={onClose}>Close</Button>
      </div>
    </div>
  );
}

/** Opens on any page when the address contains `?issue=KEY`, so every open issue has a link. */
export function IssueDrawer() {
  const [params, setParams] = useSearchParams();
  const key = params.get('issue');
  // Keeps the content in place while the panel slides out.
  const last = useRef(key);
  if (key) last.current = key;
  const close = () =>
    setParams(
      (current) => {
        current.delete('issue');
        return current;
      },
      { replace: true },
    );
  return (
    <Dialog open={key !== null} onOpenChange={(open) => !open && close()}>
      <SheetContent title={`Issue ${last.current ?? ''}`} className="sm:max-w-4xl">
        {last.current && <DrawerBody issueKey={last.current} onClose={close} />}
      </SheetContent>
    </Dialog>
  );
}
