import type { BurndownReport, CreateSprintInput, SprintView, UpdateSprintInput } from '@worknest/shared';
import { canManageSprints } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSession } from '@/features/auth/session';
import { api } from '@/lib/api';
import { poll, refreshWork } from '@/lib/query';

export const useSprints = (projectId: string | undefined) =>
  useQuery({
    queryKey: ['sprints', projectId],
    enabled: Boolean(projectId),
    queryFn: () => api.get<SprintView[]>('/sprints', { projectId }),
    refetchInterval: poll,
  });
export const useSprint = (id: string) =>
  useQuery({ queryKey: ['sprints', 'one', id], queryFn: () => api.get<SprintView>(`/sprints/${id}`) });
export const useBurndown = (id: string) =>
  useQuery({
    queryKey: ['burndown', id],
    queryFn: () => api.get<BurndownReport>(`/sprints/${id}/burndown`),
  });
export const useMayManageSprints = () => {
  const { member, config } = useSession();
  return canManageSprints(member, config);
};

const onSettled = () => void refreshWork();
export const useSaveSprint = () =>
  useMutation({
    mutationFn: ({ id, ...input }: CreateSprintInput & { id?: string; version?: number }) => {
      const { projectId, ...patch } = input;
      return id
        ? api.put<SprintView>(`/sprints/${id}`, patch as UpdateSprintInput)
        : api.post<SprintView>('/sprints', { ...patch, projectId });
    },
    meta: { silent: true },
    onSettled,
  });
export const useStartSprint = () =>
  useMutation({
    mutationFn: ({ id, ...dates }: { id: string; startDate: string; endDate: string }) =>
      api.patch<SprintView>(`/sprints/${id}/start`, dates),
    meta: { silent: true },
    onSettled,
  });
export const useCompleteSprint = () =>
  useMutation({
    mutationFn: ({ id, moveUnfinishedTo }: { id: string; moveUnfinishedTo: string | null }) =>
      api.patch<SprintView>(`/sprints/${id}/complete`, { moveUnfinishedTo }),
    meta: { silent: true },
    onSettled,
  });
export const useDeleteSprint = () =>
  useMutation({ mutationFn: (id: string) => api.delete(`/sprints/${id}`), onSettled });
