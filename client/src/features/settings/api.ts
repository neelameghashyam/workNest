import type {
  AppConfig,
  EmailSettings,
  EmailTopic,
  SessionInfo,
  UpdateConfigInput,
  UpdateWorkspaceInput,
  Workspace,
} from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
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
const EMAIL = ['email-settings'];
export const useEmailSettings = () =>
  useQuery({ queryKey: EMAIL, queryFn: () => api.get<EmailSettings>('/notifications/email') });
export const useUpdateEmailTopics = () =>
  useMutation({
    // One after another, so the last choice also wins on the server.
    scope: { id: 'email-topics' },
    mutationFn: (topics: EmailTopic[]) => api.put<EmailSettings>('/notifications/email', { topics }),
    onMutate: async (topics) => {
      await queryClient.cancelQueries({ queryKey: EMAIL });
      queryClient.setQueryData<EmailSettings>(EMAIL, (settings) => settings && { ...settings, topics });
    },
    onError: () => void queryClient.invalidateQueries({ queryKey: EMAIL }),
  });
export const useSendTestEmail = () =>
  useMutation({
    mutationFn: () => api.post('/notifications/email/test'),
    onSuccess: () => toast.success('Test email sent'),
  });

export const useLogoutEverywhere = () =>
  useMutation({
    mutationFn: () => api.post('/auth/logout-all'),
    onSuccess: () => window.location.assign('/login'),
  });
