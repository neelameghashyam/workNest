import type { NotificationList } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { poll, queryClient } from '@/lib/query';

const KEY = ['notifications'];
export const useNotifications = () =>
  useQuery({
    queryKey: KEY,
    queryFn: () => api.get<NotificationList>('/notifications'),
    refetchInterval: poll,
  });

/** Marks one notification, or all of them, as read. The badge reacts at once. */
export const useMarkRead = () =>
  useMutation({
    mutationFn: (id: string | 'all') =>
      id === 'all'
        ? api.post<NotificationList>('/notifications/read-all')
        : api.patch<NotificationList>(`/notifications/${id}/read`),
    onMutate: async (id) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      queryClient.setQueryData<NotificationList>(KEY, (list) => {
        if (!list) return list;
        const readAt = new Date().toISOString();
        const items = list.items.map((n) =>
          !n.readAt && (id === 'all' || n.id === id) ? { ...n, readAt } : n,
        );
        return { items, unread: items.filter((n) => !n.readAt).length };
      });
    },
    onSuccess: (list) => queryClient.setQueryData(KEY, list),
    onError: () => void queryClient.invalidateQueries({ queryKey: KEY }),
  });
