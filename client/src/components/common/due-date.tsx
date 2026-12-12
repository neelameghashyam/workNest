import { todayIn, type IssueStatus } from '@worknest/shared';
import { useSession } from '@/features/auth/session';
import { formatDue } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Today in the workspace's time zone, which decides what counts as overdue. */
export const useToday = () => todayIn(useSession().workspace.timezone);

export function DueDate({
  date,
  status,
  className,
}: {
  date: string | null;
  status: IssueStatus;
  className?: string;
}) {
  const today = useToday();
  if (!date) return null;
  const late = status !== 'DONE' && date < today;
  return (
    <span className={cn('tnum whitespace-nowrap', late && 'font-medium text-danger', className)}>
      {late && <span className="sr-only">Overdue: </span>}
      {formatDue(date, today)}
    </span>
  );
}
