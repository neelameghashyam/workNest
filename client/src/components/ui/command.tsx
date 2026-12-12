import { Command as Primitive } from 'cmdk';
import { Search } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export const Command = ({ className, ...props }: ComponentProps<typeof Primitive>) => (
  <Primitive className={cn('flex flex-col overflow-hidden', className)} {...props} />
);
export const CommandInput = ({
  wrapperClassName,
  className,
  ...props
}: ComponentProps<typeof Primitive.Input> & { wrapperClassName?: string }) => (
  <div className={cn('flex items-center gap-2 border-b border-line px-3', wrapperClassName)}>
    <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
    <Primitive.Input
      className={cn('h-9 w-full bg-transparent text-sm outline-none placeholder:text-ink-3', className)}
      {...props}
    />
  </div>
);
export const CommandList = ({ className, ...props }: ComponentProps<typeof Primitive.List>) => (
  <Primitive.List className={cn('max-h-72 scroll-py-1 overflow-y-auto p-1', className)} {...props} />
);
export const CommandEmpty = (props: ComponentProps<typeof Primitive.Empty>) => (
  <Primitive.Empty className="px-3 py-5 text-center text-sm text-ink-3" {...props} />
);
export const CommandGroup = ({ className, ...props }: ComponentProps<typeof Primitive.Group>) => (
  <Primitive.Group
    className={cn(
      '[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3',
      className,
    )}
    {...props}
  />
);
export const CommandItem = ({ className, ...props }: ComponentProps<typeof Primitive.Item>) => (
  <Primitive.Item
    className={cn(
      'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-sunken',
      className,
    )}
    {...props}
  />
);
