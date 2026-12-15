import {
  API_PREFIX,
  type BackupCopyStatus,
  type ImportedBackup,
  type BackupListItem,
  type BackupMeta,
  type RestorePreview,
} from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { plural } from '@/lib/format';
import { queryClient } from '@/lib/query';

const KEY = ['backups'];
export const useBackups = (enabled: boolean) =>
  useQuery({ queryKey: KEY, queryFn: () => api.get<BackupListItem[]>('/backups'), enabled });
const COPY_KEY = ['backups', 'copy'];
export const useBackupCopy = (enabled: boolean) =>
  useQuery({
    queryKey: COPY_KEY,
    queryFn: () => api.get<BackupCopyStatus>('/backups/copy'),
    enabled,
    refetchInterval: ({ state }) => (state.data?.running ? 2_000 : false),
  });
export const useCopyNow = () =>
  useMutation({
    mutationFn: () => api.post<BackupCopyStatus>('/backups/copy'),
    onSuccess: (status) => queryClient.setQueryData(COPY_KEY, status),
  });
export const useRestorePreview = (id: string) =>
  useQuery({
    queryKey: ['backup-preview', id],
    queryFn: () => api.get<RestorePreview>(`/backups/${id}/preview`),
    // What a restore would change depends on the latest data, so a preview is never reused.
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
export const backupHref = (id: string, kind: 'download' | 'archive') => `${API_PREFIX}/backups/${id}/${kind}`;

const refresh = () => void queryClient.invalidateQueries({ queryKey: KEY });
export const useCreateBackup = () =>
  useMutation({
    mutationFn: () => api.post<BackupMeta>('/backups'),
    onSuccess: () => {
      toast.success('Backup created');
      refresh();
    },
  });
export const useImportBackup = () =>
  useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set('file', file);
      return api.post<ImportedBackup>('/backups/import', form);
    },
    onSuccess: ({ filesAdded }) => {
      toast.success(
        filesAdded ? `Backup added with ${plural(filesAdded, 'attached file')}` : 'Backup added',
        { description: 'Nothing is restored until you choose to.' },
      );
      refresh();
    },
  });
export const useDeleteBackup = () =>
  useMutation({ mutationFn: (id: string) => api.delete(`/backups/${id}`), onSettled: refresh });
export const useRestoreBackup = () =>
  useMutation({
    mutationFn: ({ id, ...input }: { id: string; confirm: string; checksum: string }) =>
      api.post<{ safetyBackupId: string }>(`/backups/${id}/restore`, input),
    meta: { silent: true },
    onSuccess: () => {
      toast.success('Backup restored. The data from before is kept as a backup.');
      void queryClient.invalidateQueries();
    },
  });
