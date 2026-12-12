import { can, type AppConfig, type AuthStatus, type Permission, type SessionInfo } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { api, setCsrfToken } from '@/lib/api';
import { queryClient } from '@/lib/query';

export const useAuthStatus = () =>
  useQuery({ queryKey: ['auth-status'], queryFn: () => api.get<AuthStatus>('/auth/status') });

export const useSessionQuery = (enabled: boolean) =>
  useQuery({
    queryKey: ['session'],
    enabled,
    queryFn: async () => {
      const session = await api.get<SessionInfo>('/auth/me');
      setCsrfToken(session.csrfToken);
      return session;
    },
  });

interface Session extends SessionInfo {
  isOwner: boolean;
  can: (permission: Permission) => boolean;
}
const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ session, children }: { session: SessionInfo; children: ReactNode }) {
  const value = useMemo<Session>(
    () => ({
      ...session,
      isOwner: session.member.role === 'OWNER',
      can: (permission) => can(session.member, permission),
    }),
    [session],
  );
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs a signed-in member');
  return session;
}
export const useConfig = (): AppConfig => useSession().config;

/** Starts over with an empty cache, so nothing of the previous account stays in memory. */
export async function enterWorkspace() {
  queryClient.clear();
  await queryClient.refetchQueries({ queryKey: ['auth-status'] });
}

export const useLogout = () =>
  useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSuccess: () => {
      setCsrfToken('');
      // A full page load also drops everything held by components.
      window.location.assign('/login');
    },
  });
