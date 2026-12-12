import type { StorageStatus } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/query';

const KEY = ['storage-status'];
export const useStorageStatus = (every: number, enabled = true) =>
  useQuery({
    queryKey: KEY,
    queryFn: () => api.get<StorageStatus>('/storage/status'),
    refetchInterval: every,
    enabled,
  });

export const useStorageAction = () =>
  useMutation({
    mutationFn: (action: 'recover' | 'rebuild-indexes') => api.post<StorageStatus>(`/storage/${action}`),
    onSuccess: (status, action) => {
      queryClient.setQueryData(KEY, status);
      if (action === 'rebuild-indexes') toast.success('All records were read again from their files');
      else if (status.state === 'READY') toast.success('Storage is working');
      void queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== KEY[0] });
    },
  });
