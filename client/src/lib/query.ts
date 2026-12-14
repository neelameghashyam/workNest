import { MutationCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, errorMessage } from './api';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { /** The form shows the error itself. */ silent?: boolean };
  }
}

/** The change was accepted and will be completed by the server. It must not be sent again. */
export const isDeferred = (error: unknown) => error instanceof ApiError && error.code === 'WRITE_DEFERRED';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: (count, error) =>
        count < 2 && (!(error instanceof ApiError) || error.status === 0 || error.status >= 500),
    },
  },
  mutationCache: new MutationCache({
    onError: (error, _variables, _context, mutation) => {
      // A deferred write finishes on its own, so it is a warning rather than a failure.
      if (isDeferred(error)) toast.warning(errorMessage(error));
      else if (!mutation.meta?.silent) toast.error(errorMessage(error));
    },
  }),
});

/** Everything that can change when work changes. Lists refetch only while something shows them. */
const WORK_KEYS = [
  'issues',
  'issue',
  'projects',
  'sprints',
  'burndown',
  'dashboard',
  'calendar',
  'reports',
  'worklogs',
  'activity',
  'team-stats',
  'search',
  'trash',
];
export const refreshWork = () =>
  queryClient.invalidateQueries({ predicate: (q) => WORK_KEYS.includes(String(q.queryKey[0])) });

/** Picks up the work of teammates. Pauses while own changes are being saved, so they never flicker. */
export const poll = () => (queryClient.isMutating() ? false : 30_000);
