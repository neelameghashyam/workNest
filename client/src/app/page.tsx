import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface Crumb {
  label: string;
  to?: string;
}
export const CrumbsContext = createContext<(crumbs: Crumb[]) => void>(() => undefined);

interface PageProps {
  title: string;
  /** Steps before this page. The page itself is added automatically. */
  crumbs?: Crumb[];
  heading?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** `full` is for boards and calendars, which use all the room there is. `bare` leaves everything to the page. */
  width?: 'normal' | 'full' | 'bare';
  children: ReactNode;
}

export function Page({
  title,
  crumbs,
  heading,
  description,
  actions,
  width = 'normal',
  children,
}: PageProps) {
  const setCrumbs = useContext(CrumbsContext);
  const trail = JSON.stringify([...(crumbs ?? []), { label: title }]);
  useEffect(() => {
    document.title = `${title} · Worknest`;
    setCrumbs(JSON.parse(trail) as Crumb[]);
  }, [title, trail, setCrumbs]);
  if (width === 'bare') return children;
  return (
    <div
      className={cn(
        'flex flex-col gap-5 px-4 py-5 sm:px-6 short:gap-4 short:py-4',
        width === 'full' ? 'h-full min-h-0' : 'mx-auto w-full max-w-6xl',
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {heading ?? <h1 className="text-xl">{title}</h1>}
          {description && <p className="mt-0.5 text-sm text-ink-2">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
