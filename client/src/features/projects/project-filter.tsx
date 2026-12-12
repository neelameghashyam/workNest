import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { Select } from '@/components/ui/select';
import { isOpen, useProjects } from './api';

/** An optional project filter for pages that cover the whole workspace, kept in the address. */
export function useProjectFilter() {
  const { data: projects = [] } = useProjects();
  const [params, setParams] = useSearchParams();
  const key = params.get('project')?.toUpperCase() ?? null;
  const project = projects.find((p) => p.key === key);
  const setProject = useCallback(
    (next: string | null) =>
      setParams(
        (current) => {
          if (next) current.set('project', next);
          else current.delete('project');
          return current;
        },
        { replace: true },
      ),
    [setParams],
  );
  return { project, projectId: project?.id, setProject };
}

export function ProjectFilter({ filter }: { filter: ReturnType<typeof useProjectFilter> }) {
  const { data: projects = [] } = useProjects();
  const { project, setProject } = filter;
  return (
    <Select
      aria-label="Project"
      className="w-44"
      value={project?.key ?? 'all'}
      onChange={(key) => setProject(key === 'all' ? null : key)}
      options={[
        { value: 'all', label: 'All projects' },
        ...projects
          .filter((p) => isOpen(p) || p.id === project?.id)
          .map((p) => ({ value: p.key, label: p.name })),
      ]}
    />
  );
}
