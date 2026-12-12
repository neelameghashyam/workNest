import { useCallback, type ComponentProps } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

/** Opens an issue in the side panel, or replaces the page when already on a full issue page. */
export function useIssueHref() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  return useCallback(
    (key: string) => {
      if (pathname.startsWith('/issues/')) return `/issues/${key}`;
      const next = new URLSearchParams(params);
      next.set('issue', key);
      return `${pathname}?${next}`;
    },
    [pathname, params],
  );
}

export function IssueLink({
  issueKey,
  ...props
}: Omit<ComponentProps<typeof Link>, 'to'> & { issueKey: string }) {
  const href = useIssueHref();
  return <Link to={href(issueKey)} {...props} />;
}

export const issueUrl = (key: string) => `${window.location.origin}/issues/${key}`;
