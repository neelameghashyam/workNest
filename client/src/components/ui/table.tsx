import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const Table = ({ className, ...props }: ComponentProps<'table'>) => (
  // Positioned, so that hidden texts inside cells scroll along instead of widening the page.
  <div className="relative overflow-x-auto">
    <table
      className={cn(
        'w-full border-collapse text-sm [&_:is(td,th):first-child]:pl-4 [&_:is(td,th):last-child]:pr-4',
        className,
      )}
      {...props}
    />
  </div>
);
export const Th = ({ className, ...props }: ComponentProps<'th'>) => (
  <th
    className={cn(
      'h-8 border-b border-line px-3 text-left text-xs font-medium whitespace-nowrap text-ink-3',
      className,
    )}
    {...props}
  />
);
export const Td = ({ className, ...props }: ComponentProps<'td'>) => (
  <td className={cn('h-10 border-b border-line px-3 group-last/row:border-b-0', className)} {...props} />
);
export const Tr = ({ className, ...props }: ComponentProps<'tr'>) => (
  <tr className={cn('group/row hover:bg-sunken/60', className)} {...props} />
);
