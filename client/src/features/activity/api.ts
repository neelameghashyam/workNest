import type { ActivityEvent } from '@worknest/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const useProjectActivity = (projectId: string) =>
  useQuery({
    queryKey: ['activity', 'project', projectId],
    queryFn: () => api.get<ActivityEvent[]>('/activity', { projectId, limit: 15 }),
  });

const PAGE = 50;
export const useActivity = (filters: { projectId?: string | undefined; actorId?: string | undefined }) =>
  useInfiniteQuery({
    queryKey: ['activity', 'all', filters],
    queryFn: ({ pageParam }) =>
      api.get<ActivityEvent[]>('/activity', { ...filters, limit: PAGE, before: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)!.at : undefined),
  });
