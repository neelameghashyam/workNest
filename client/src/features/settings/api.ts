import type {
  AppConfig,
  SessionInfo,
  UpdateConfigInput,
  UpdateWorkspaceInput,
  Workspace,
} from '@worknest/shared';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { queryClient, refreshWork } from '@/lib/query';

const store = (patch: Partial<Pick<SessionInfo, 'config' | 'workspace'>>) => {
  queryClient.setQueryData<SessionInfo>(['session'], (session) => session && { ...session, ...patch });
  toast.success('Settings saved');
  void refreshWork();
};

export const useUpdateWorkspace = () =>
  useMutation({
    mutationFn: (patch: UpdateWorkspaceInput) => api.patch<Workspace>('/settings/workspace', patch),
    onSuccess: (workspace) => store({ workspace }),
  });
export const useUpdateConfig = () =>
  useMutation({
    mutationFn: (patch: UpdateConfigInput) => api.patch<AppConfig>('/settings/config', patch),
    onSuccess: (config) => store({ config }),
  });
export const useLogoutEverywhere = () =>
  useMutation({
    mutationFn: () => api.post('/auth/logout-all'),
    onSuccess: () => window.location.assign('/login'),
  });
