import { Check, ChevronsUpDown } from 'lucide-react';
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { cn } from '@/lib/utils';
import { useStoredState } from '@/lib/use-stored-state';
import { isOpen, useCurrentProject } from './api';

/** Pages that show one project and follow the switcher. */
const FOLLOWS = ['/boards', '/backlog', '/sprints'];

export function ProjectSwitcher({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: (() => void) | undefined;
}) {
  const { projects, project, setProject } = useCurrentProject();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [remembered, remember] = useStoredState<string | null>('project', null);
  const key = project?.key;
  // Following a link to another project's board makes that the current project everywhere.
  useEffect(() => {
    if (key && key !== remembered && FOLLOWS.includes(pathname)) remember(key);
  }, [key, remembered, remember, pathname]);

  const choose = (next: string) => {
    if (FOLLOWS.includes(pathname)) setProject(next);
    else {
      remember(next);
      void navigate(`/projects/${next}`);
    }
    onNavigate?.();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'mx-2 flex h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-2 text-left text-sm hover:bg-sunken',
          collapsed && 'justify-center px-0',
        )}
      >
        <span className="sr-only">Current project:</span>
        <span className="rounded-sm bg-sunken px-1 font-mono text-2xs leading-5 text-ink-2">
          {(project?.key ?? '–').slice(0, collapsed ? 3 : 10)}
        </span>
        {collapsed && <span className="sr-only">{project?.name}</span>}
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate">{project?.name ?? 'No project yet'}</span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-ink-3" aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Switch project</DropdownMenuLabel>
        {projects?.filter(isOpen).map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => choose(p.key)}>
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <span className="font-mono text-xs text-ink-3">{p.key}</span>
            <Check className={cn('text-accent-ink!', p.id !== project?.id && 'invisible')} aria-hidden />
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void navigate('/projects')}>All projects</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate('/projects?new=1')}>New project…</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
