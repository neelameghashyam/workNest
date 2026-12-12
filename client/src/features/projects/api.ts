import type { CreateProjectInput, ProjectView, UpdateProjectInput } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { api } from '@/lib/api';
import { poll, queryClient, refreshWork } from '@/lib/query';
import { useStoredState } from '@/lib/use-stored-state';

export const useProjects = () =>
  useQuery({
    queryKey: ['projects'],
    queryFn: () => api.get<ProjectView[]>('/projects'),
    refetchInterval: poll,
  });
export const useProject = (idOrKey: string | null | undefined) => {
  const projects = useProjects();
  const wanted = idOrKey?.toUpperCase();
  return {
    ...projects,
    data: projects.data?.find((p) => p.id === idOrKey || p.key === wanted),
  };
};
export const isOpen = (project: Pick<ProjectView, 'status'>) => project.status !== 'ARCHIVED';

/** The project that boards, backlog and sprints show: from the address, or the last one used. */
export function useCurrentProject() {
  const { data: projects, ...query } = useProjects();
  const [params, setParams] = useSearchParams();
  const [remembered, remember] = useStoredState<string | null>('project', null);
  const wanted = params.get('project')?.toUpperCase();
  const project = useMemo(() => {
    const open = projects?.filter(isOpen) ?? [];
    return (
      projects?.find((p) => p.key === wanted) ??
      open.find((p) => p.key === remembered) ??
      open.find((p) => p.status === 'ACTIVE') ??
      open[0]
    );
  }, [projects, wanted, remembered]);
  const setProject = useCallback(
    (key: string) => {
      remember(key);
      // Filters such as components and sprints only make sense within one project.
      setParams({ project: key });
    },
    [remember, setParams],
  );
  return { ...query, projects, project, setProject };
}

const store = (project: ProjectView) => {
  queryClient.setQueryData<ProjectView[]>(['projects'], (list) =>
    list?.some((p) => p.id === project.id)
      ? list.map((p) => (p.id === project.id ? project : p))
      : [...(list ?? []), project],
  );
  void refreshWork();
};

export const useCreateProject = () =>
  useMutation({
    mutationFn: (input: CreateProjectInput) => api.post<ProjectView>('/projects', input),
    meta: { silent: true },
    onSuccess: store,
  });
export const useUpdateProject = (silent = false) =>
  useMutation({
    mutationFn: ({ id, ...patch }: UpdateProjectInput & { id: string }) =>
      api.put<ProjectView>(`/projects/${id}`, patch),
    meta: { silent },
    onSuccess: store,
    onError: () => void queryClient.invalidateQueries({ queryKey: ['projects'] }),
  });
