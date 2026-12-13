import { LogOut, Menu as MenuIcon, Monitor, Moon, PanelLeft, Plus, Search, Sun } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { Logo } from '@/components/common/logo';
import { MemberAvatar } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tip,
} from '@/components/ui/menu';
import { ErrorState, Skeleton } from '@/components/ui/surface';
import {
  SessionProvider,
  useAuthStatus,
  useLogout,
  useSession,
  useSessionQuery,
} from '@/features/auth/session';
import { CreateIssueProvider, useOpenCreateIssue } from '@/features/issues/create-issue';
import { IssueDrawer } from '@/features/issues/issue-drawer';
import { NotificationBell } from '@/features/notifications/notification-bell';
import { ProjectSwitcher } from '@/features/projects/project-switcher';
import { SearchPalette } from '@/features/search/search-palette';
import { StorageAlert } from '@/features/storage/storage-alert';
import { setTheme, useTheme, type Theme } from '@/lib/theme';
import { useStoredState } from '@/lib/use-stored-state';
import { cn } from '@/lib/utils';
import { NAV } from './nav';
import { CrumbsContext, type Crumb } from './page';
import { SaveStatus } from './save-status';

function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const { workspace, isOwner } = useSession();
  return (
    <div className="flex h-full flex-col">
      <Link
        to="/"
        {...(onNavigate ? { onClick: onNavigate } : {})}
        className={cn('flex h-12 shrink-0 items-center gap-2.5 px-4', collapsed && 'justify-center px-0')}
      >
        <Logo className="size-6 shrink-0" />
        {!collapsed && <span className="truncate font-semibold">{workspace.name}</span>}
        {collapsed && <span className="sr-only">{workspace.name}</span>}
      </Link>
      <ProjectSwitcher collapsed={collapsed} onNavigate={onNavigate} />
      <nav
        aria-label="Main"
        className="relative mt-2 scrollbar-none min-h-0 flex-1 overflow-y-auto px-2 pb-4 short:mt-1 short:pb-2"
      >
        {NAV.map((group) => (
          <div
            key={group.label}
            className="mt-3 first:mt-1 short:mt-1.5 short:border-t short:border-line short:pt-1.5 short:first:mt-0 short:first:border-0"
          >
            {collapsed ? (
              <div className="mx-2 mb-2 h-px bg-line" />
            ) : (
              <h2 className="px-2 pb-1 text-xs font-normal text-ink-3 short:sr-only">{group.label}</h2>
            )}
            <ul className="flex flex-col gap-px">
              {group.items
                .filter((item) => isOwner || !item.ownerOnly)
                .map((item) => (
                  <li key={item.to}>
                    <Tip content={collapsed ? item.label : null} side="right">
                      <NavLink
                        to={item.to}
                        end={item.to === '/'}
                        aria-label={item.label}
                        {...(onNavigate ? { onClick: onNavigate } : {})}
                        className={({ isActive }) =>
                          cn(
                            'flex h-8 items-center gap-2.5 rounded-md px-2 text-sm text-ink-2 hover:bg-line/60 hover:text-ink short:h-6.5',
                            isActive &&
                              'bg-accent-soft font-medium text-accent-ink hover:bg-accent-soft hover:text-accent-ink',
                            collapsed && 'justify-center',
                          )
                        }
                      >
                        <item.icon className="size-4 shrink-0" aria-hidden />
                        {!collapsed && item.label}
                      </NavLink>
                    </Tip>
                  </li>
                ))}
            </ul>
          </div>
        ))}
      </nav>
    </div>
  );
}

function UserMenu() {
  const { member } = useSession();
  const theme = useTheme();
  const logout = useLogout();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="Account" className="rounded-full">
        <MemberAvatar id={member.id} size="md" tip={false} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="px-2 py-1.5">
          <p className="truncate text-sm font-medium">{member.name}</p>
          <p className="truncate text-xs text-ink-3">{member.email}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as Theme)}>
          <DropdownMenuRadioItem value="light">
            <Sun /> Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon /> Dark
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor /> Match system
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => logout.mutate()}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex items-center gap-1.5 text-sm">
        {crumbs.map((crumb, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li
              key={`${i}${crumb.label}`}
              className={cn('flex min-w-0 items-center gap-1.5', !last && 'hidden shrink-0 sm:flex')}
            >
              {crumb.to && !last ? (
                <Link to={crumb.to} className="max-w-48 truncate text-ink-2 hover:text-ink hover:underline">
                  {crumb.label}
                </Link>
              ) : (
                <span className="truncate" aria-current={last ? 'page' : undefined}>
                  {crumb.label}
                </span>
              )}
              {!last && (
                <span aria-hidden className="text-ink-3">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);

/** C creates an issue, / and Ctrl+K open search. They stay quiet while someone is typing or a dialog is open. */
function useShortcuts(openSearch: () => void, createIssue: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openSearch();
        return;
      }
      const target = event.target as HTMLElement;
      if (
        command ||
        event.altKey ||
        target.closest('input, textarea, select, [contenteditable=true], [role=dialog], [role=menu]')
      )
        return;
      if (event.key === '/') openSearch();
      else if (event.key.toLowerCase() === 'c') createIssue();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openSearch, createIssue]);
}

function Frame() {
  const { isOwner } = useSession();
  const [collapsed, setCollapsed] = useStoredState('sidebar-collapsed', false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [crumbs, setCrumbs] = useState<Crumb[]>([]);
  const [searching, setSearching] = useState(false);
  const createIssue = useOpenCreateIssue();
  useShortcuts(
    useCallback(() => setSearching(true), []),
    createIssue,
  );
  const updateCrumbs = useCallback((next: Crumb[]) => setCrumbs(next), []);
  return (
    <CrumbsContext value={updateCrumbs}>
      <a
        href="#main"
        className="sr-only z-60 rounded-md bg-accent px-3 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <div className="relative flex h-dvh overflow-hidden">
        <aside
          className={cn(
            'hidden shrink-0 border-r border-line bg-canvas transition-[width] duration-150 lg:block',
            collapsed ? 'w-14' : 'w-58',
          )}
        >
          <Sidebar collapsed={collapsed} />
        </aside>
        <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent title="Navigation" side="left" className="max-w-64 bg-canvas">
            <Sidebar collapsed={false} onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Dialog>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 sm:px-4">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <MenuIcon />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="-ml-1.5 hidden lg:inline-flex"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeft />
            </Button>
            <Breadcrumbs crumbs={crumbs} />
            <SaveStatus />
            <button
              type="button"
              onClick={() => setSearching(true)}
              className="hidden h-8 w-56 items-center gap-2 rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink-3 hover:bg-sunken md:flex"
            >
              <Search className="size-4" aria-hidden /> Search
              <kbd className="ml-auto font-mono text-2xs">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Search"
              onClick={() => setSearching(true)}
            >
              <Search />
            </Button>
            <Tip content="New issue (C)">
              <Button variant="primary" aria-label="New issue" onClick={() => createIssue()}>
                <Plus /> <span className="hidden sm:inline">New issue</span>
              </Button>
            </Tip>
            <NotificationBell />
            <UserMenu />
          </header>
          {isOwner && <StorageAlert />}
          <main id="main" tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto outline-none">
            <Outlet />
          </main>
        </div>
      </div>
      <IssueDrawer />
      <SearchPalette open={searching} onOpenChange={setSearching} />
    </CrumbsContext>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading Worknest" className="flex h-dvh">
      <div className="hidden w-58 flex-col gap-4 border-r border-line p-4 lg:flex">
        <Skeleton className="mb-3 h-6 w-32" />
        {Array.from({ length: 7 }, (_, i) => (
          <Skeleton key={i} className="h-4 w-40" />
        ))}
      </div>
      <div className="flex-1">
        <div className="h-12 border-b border-line bg-surface" />
        <Skeleton className="m-6 h-6 w-48" />
      </div>
    </div>
  );
}

/** Lets members in and sends everyone else to the right entrance. */
export function AppShell() {
  const location = useLocation();
  const status = useAuthStatus();
  const session = useSessionQuery(status.data?.authenticated === true);
  const { refetch } = status;
  useEffect(() => {
    const signedOut = () => void refetch();
    window.addEventListener('worknest:signed-out', signedOut);
    return () => window.removeEventListener('worknest:signed-out', signedOut);
  }, [refetch]);

  const failed = status.error ?? (status.data?.authenticated ? session.error : null);
  if (failed && !session.data) return <ErrorState error={failed} onRetry={() => void refetch()} />;
  if (!status.data) return <Loading />;
  if (!status.data.initialized) return <Navigate to="/setup" replace />;
  if (!status.data.authenticated) {
    const returnTo = location.pathname + location.search;
    const query = returnTo === '/' ? '' : `?returnTo=${encodeURIComponent(returnTo)}`;
    return <Navigate to={`/login${query}`} replace />;
  }
  if (!session.data) return <Loading />;
  return (
    <SessionProvider session={session.data}>
      <CreateIssueProvider>
        <Frame />
      </CreateIssueProvider>
    </SessionProvider>
  );
}
