import { MutationCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, errorMessage } from './api';

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { /** The form shows the error itself. */ silent?: boolean };
  }
}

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
      if (mutation.meta?.silent) return;
      // A deferred write finishes on its own, so it is a warning rather than a failure.
      if (error instanceof ApiError && error.code === 'WRITE_DEFERRED') toast.warning(error.message);
      else toast.error(errorMessage(error));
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
];
export const refreshWork = () =>
  queryClient.invalidateQueries({ predicate: (q) => WORK_KEYS.includes(String(q.queryKey[0])) });
