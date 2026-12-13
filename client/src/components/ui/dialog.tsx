import { X } from 'lucide-react';
import { AlertDialog as AlertPrimitive, Dialog as DialogPrimitive } from 'radix-ui';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';

const overlay =
  'fixed inset-0 z-50 bg-black/35 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 dark:bg-black/60';

/** Escape inside the text editor closes its own menus; it must never throw away what was typed. */
const keepEditorOpen = (event: KeyboardEvent) => {
  if (event.target instanceof Element && event.target.closest('[data-editor]')) event.preventDefault();
};

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

interface ContentProps extends Omit<ComponentProps<typeof DialogPrimitive.Content>, 'title'> {
  title: ReactNode;
  description?: ReactNode;
  /** Keeps the title for assistive technology only and leaves out the close button. */
  bare?: boolean;
}

export function DialogContent({ title, description, bare, className, children, ...props }: ContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlay} />
      <DialogPrimitive.Content
        onEscapeKeyDown={keepEditorOpen}
        {...(description ? {} : { 'aria-describedby': undefined })}
        className={cn(
          'fixed top-[8vh] left-1/2 z-50 flex max-h-[84vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 flex-col rounded-md border border-line bg-raised shadow-pop outline-none',
          'data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0',
          className,
        )}
        {...props}
      >
        {bare && <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>}
        <div className={cn('flex items-start gap-3 border-b border-line px-5 py-3.5', bare && 'hidden')}>
          <div className="min-w-0 flex-1">
            {!bare && <DialogPrimitive.Title className="text-lg">{title}</DialogPrimitive.Title>}
            {description && (
              <DialogPrimitive.Description className="mt-0.5 text-sm text-ink-2">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close">
              <X />
            </Button>
          </DialogPrimitive.Close>
        </div>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
export const DialogBody = ({ className, ...props }: ComponentProps<'div'>) => (
  <div className={cn('relative min-h-0 flex-1 overflow-y-auto px-5 py-4', className)} {...props} />
);
export const DialogFooter = ({ className, ...props }: ComponentProps<'div'>) => (
  <div
    className={cn('flex items-center justify-end gap-2 border-t border-line px-5 py-3', className)}
    {...props}
  />
);

interface SheetProps extends Omit<ComponentProps<typeof DialogPrimitive.Content>, 'title'> {
  title: string;
  side?: 'left' | 'right';
}
/** Panel anchored to a screen edge. The visible heading is up to the content. */
export function SheetContent({ title, side = 'right', className, children, ...props }: SheetProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlay} />
      <DialogPrimitive.Content
        onEscapeKeyDown={keepEditorOpen}
        aria-describedby={undefined}
        className={cn(
          'fixed inset-y-0 z-50 flex w-full flex-col bg-surface shadow-pop duration-200 outline-none',
          'data-[state=closed]:animate-out data-[state=open]:animate-in',
          side === 'right'
            ? 'right-0 border-l border-line data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right'
            : 'left-0 border-r border-line data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left',
          className,
        )}
        {...props}
      >
        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
        {children}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

interface ConfirmProps {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  title: string;
  description: ReactNode;
  action: string;
  tone?: 'danger' | 'primary';
  /** The dialog stays open while the returned promise is pending, and when it rejects. */
  onConfirm: () => Promise<unknown>;
}

export function ConfirmDialog({
  trigger,
  open,
  onOpenChange,
  title,
  description,
  action,
  tone = 'danger',
  onConfirm,
}: ConfirmProps) {
  const [own, setOwn] = useState(false);
  const [busy, setBusy] = useState(false);
  const shown = open ?? own;
  const setShown = onOpenChange ?? setOwn;
  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      setShown(false);
    } catch {
      // The failure is already reported by the mutation that was run.
    } finally {
      setBusy(false);
    }
  };
  return (
    <AlertPrimitive.Root open={shown} onOpenChange={(next) => !busy && setShown(next)}>
      {trigger && <AlertPrimitive.Trigger asChild>{trigger}</AlertPrimitive.Trigger>}
      <AlertPrimitive.Portal>
        <AlertPrimitive.Overlay className={overlay} />
        <AlertPrimitive.Content className="fixed top-[20vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 rounded-md border border-line bg-raised p-5 shadow-pop outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <AlertPrimitive.Title className="text-lg">{title}</AlertPrimitive.Title>
          <AlertPrimitive.Description asChild>
            <div className="mt-1.5 text-sm text-ink-2">{description}</div>
          </AlertPrimitive.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertPrimitive.Cancel asChild>
              <Button disabled={busy}>Cancel</Button>
            </AlertPrimitive.Cancel>
            <Button variant={tone} loading={busy} onClick={() => void confirm()}>
              {action}
            </Button>
          </div>
        </AlertPrimitive.Content>
      </AlertPrimitive.Portal>
    </AlertPrimitive.Root>
  );
}
