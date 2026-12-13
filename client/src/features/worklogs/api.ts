import type { Worklog, WorklogInput, WorklogView } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { refreshWork } from '@/lib/query';

export interface WorklogFilters {
  issueId?: string;
  projectId?: string | undefined;
  memberId?: string | undefined;
  from?: string;
  to?: string;
}
export const useWorklogs = (filters: WorklogFilters) =>
  useQuery({
    queryKey: ['worklogs', filters],
    queryFn: () => api.get<WorklogView[]>('/worklogs', { ...filters }),
  });

const onSettled = () => void refreshWork();
export const useSaveWorklog = () =>
  useMutation({
    mutationFn: ({ id, issueId, ...input }: WorklogInput & { id?: string; issueId: string }) =>
      id
        ? api.put<Worklog>(`/worklogs/${id}`, input)
        : api.post<Worklog>(`/issues/${issueId}/worklogs`, input),
    meta: { silent: true },
    onSettled,
  });
export const useDeleteWorklog = () =>
  useMutation({ mutationFn: (id: string) => api.delete(`/worklogs/${id}`), onSettled });
