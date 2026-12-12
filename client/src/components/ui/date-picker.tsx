import { addDays, startOfWeek } from '@worknest/shared';
import { addMonths, format, parseISO, startOfMonth } from 'date-fns';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useToday } from '@/components/common/due-date';
import { useSession } from '@/features/auth/session';
import { formatDay } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { controlClass, type ControlProps } from './field';
import { Popover, PopoverContent, PopoverTrigger } from './menu';

const iso = (date: Date) => format(date, 'yyyy-MM-dd');
const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

function MonthGrid({
  value,
  min,
  onPick,
}: {
  value: string | null;
  min?: string | undefined;
  onPick: (day: string) => void;
}) {
  const today = useToday();
  const { weekStartsOn } = useSession().workspace;
  const [cursor, setCursor] = useState(value ?? today);
  const grid = useRef<HTMLDivElement>(null);
  const month = cursor.slice(0, 7);
  const first = startOfWeek(`${month}-01`, weekStartsOn);
  const days = Array.from({ length: 42 }, (_, i) => addDays(first, i));

  useEffect(() => {
    grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [cursor]);
  const turn = (by: number) => setCursor(iso(addMonths(startOfMonth(parseISO(cursor)), by)));

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => turn(-1)}>
          <ChevronLeft />
        </Button>
        <span className="text-sm font-medium" aria-live="polite">
          {format(parseISO(cursor), 'MMMM yyyy')}
        </span>
        <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => turn(1)}>
          <ChevronRight />
        </Button>
      </div>
      <div
        ref={grid}
        role="group"
        aria-label="Choose a day"
        className="grid grid-cols-7"
        onKeyDown={(e) => {
          const step = STEPS[e.key];
          if (e.key === 'PageUp' || e.key === 'PageDown') turn(e.key === 'PageUp' ? -1 : 1);
          else if (step) setCursor(addDays(cursor, step));
          else return;
          e.preventDefault();
        }}
      >
        {days.slice(0, 7).map((day) => (
          <span key={day} aria-hidden className="pb-1 text-center text-2xs text-ink-3">
            {format(parseISO(day), 'EEEEEE')}
          </span>
        ))}
        {days.map((day) => (
          <button
            key={day}
            type="button"
            tabIndex={day === cursor ? 0 : -1}
            disabled={min !== undefined && day < min}
            aria-label={format(parseISO(day), 'EEEE d MMMM yyyy')}
            aria-pressed={day === value}
            aria-current={day === today ? 'date' : undefined}
            onClick={() => onPick(day)}
            className={cn(
              'tnum flex size-8 items-center justify-center rounded-sm text-sm hover:bg-sunken disabled:opacity-35',
              !day.startsWith(month) && 'text-ink-3',
              day === today && 'font-semibold text-accent-ink',
              day === value && 'bg-accent text-on-accent hover:bg-accent-hover',
            )}
          >
            {Number(day.slice(8))}
          </button>
        ))}
      </div>
    </div>
  );
}

interface DatePickerProps extends Partial<ControlProps> {
  value: string | null;
  onChange: (day: string | null) => void;
  min?: string | undefined;
  required?: boolean;
  placeholder?: string;
  disabled?: boolean;
  variant?: 'field' | 'plain';
  'aria-label'?: string;
  className?: string;
}

export function DatePicker({
  value,
  onChange,
  min,
  required,
  placeholder = 'Set date',
  variant = 'field',
  className,
  'aria-label': label,
  ...props
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const pick = (day: string | null) => {
    setOpen(false);
    if (day !== value) onChange(day);
  };
  const shown = value ? formatDay(value) : placeholder;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={label && `${label}: ${shown}`}
        className={cn(
          variant === 'field'
            ? cn(controlClass, 'flex items-center justify-between gap-2 text-left')
            : 'flex min-h-7 w-full items-center rounded-md px-1.5 text-left text-sm hover:bg-sunken disabled:pointer-events-none aria-expanded:bg-sunken',
          className,
        )}
        {...props}
      >
        <span className={cn('tnum truncate', !value && 'text-ink-3')}>{shown}</span>
        {variant === 'field' && <Calendar aria-hidden className="size-4 shrink-0 text-ink-3" />}
      </PopoverTrigger>
      <PopoverContent
        aria-label={label ?? 'Choose a date'}
        className="w-auto"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <MonthGrid value={value} min={min} onPick={pick} />
        {value && !required && (
          <div className="mt-2 border-t border-line pt-2">
            <Button size="sm" variant="ghost" onClick={() => pick(null)}>
              Clear date
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
