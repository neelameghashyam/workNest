import type { CreatedInvitation, InvitationView, Member, TeamStats } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryClient, refreshWork } from '@/lib/query';

export const useMembers = () =>
  useQuery({
    queryKey: ['members'],
    queryFn: () => api.get<Member[]>('/team/members'),
    staleTime: 60_000,
  });
export const useActiveMembers = () => (useMembers().data ?? []).filter((m) => m.status === 'ACTIVE');

export const useTeamStats = () =>
  useQuery({ queryKey: ['team-stats'], queryFn: () => api.get<TeamStats>('/team/stats') });

export const useInvitations = (enabled: boolean) =>
  useQuery({
    queryKey: ['invitations'],
    enabled,
    queryFn: () => api.get<InvitationView[]>('/team/invitations'),
  });

const refreshTeam = () => {
  for (const key of ['members', 'invitations', 'team-stats'])
    void queryClient.invalidateQueries({ queryKey: [key] });
};

export const useInvite = () =>
  useMutation({
    mutationFn: (email: string) => api.post<CreatedInvitation>('/team/invitations', { email }),
    meta: { silent: true },
    onSuccess: refreshTeam,
  });
export const useRevokeInvitation = () =>
  useMutation({
    mutationFn: (id: string) => api.post(`/team/invitations/${id}/revoke`),
    onSettled: refreshTeam,
  });
export const useUpdateMember = () =>
  useMutation({
    mutationFn: ({ id, ...patch }: { id: string; status?: 'ACTIVE'; weeklyCapacityMinutes?: number }) =>
      api.patch<Member>(`/team/members/${id}`, patch),
    onSuccess: refreshTeam,
  });
export const useRemoveMember = () =>
  useMutation({
    mutationFn: (id: string) => api.delete<Member>(`/team/members/${id}`),
    onSuccess: () => {
      refreshTeam();
      void refreshWork();
    },
  });
