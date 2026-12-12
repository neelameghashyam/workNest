import { useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Panel } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';

/**
 * A copy of saved values to edit. It follows the saved values until the first edit,
 * and again after saving or discarding.
 */
export function useDraft<T extends object>(saved: T) {
  const [edits, setEdits] = useState<Partial<T>>({});
  const value = { ...saved, ...edits };
  return {
    value,
    dirty: JSON.stringify(value) !== JSON.stringify(saved),
    set: (patch: Partial<T>) => setEdits((current) => ({ ...current, ...patch })),
    reset: () => setEdits({}),
  };
}

/** A settings panel that is saved as a whole. Members can read it, only the owner can change it. */
export function SettingsForm({
  title,
  description,
  dirty,
  saving,
  error,
  onSave,
  onDiscard,
  children,
}: {
  title: string;
  description?: ReactNode;
  dirty: boolean;
  saving: boolean;
  /** Why the current values cannot be saved. */
  error?: string | undefined;
  onSave: () => void;
  onDiscard: () => void;
  children: ReactNode;
}) {
  const { isOwner } = useSession();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (dirty && !error) onSave();
  };
  return (
    <form noValidate onSubmit={submit}>
      <Panel title={title}>
        <fieldset disabled={!isOwner} className="flex min-w-0 flex-col gap-4 px-4 py-4">
          <legend className="sr-only">{title}</legend>
          {description && <p className="max-w-prose text-sm text-ink-2">{description}</p>}
          {children}
        </fieldset>
        {isOwner && (
          <footer className="flex min-h-13 items-center justify-end gap-2 border-t border-line px-4 py-2.5">
            {error && (
              <p role="alert" className="mr-auto text-sm text-danger">
                {error}
              </p>
            )}
            {dirty && (
              <Button onClick={onDiscard} disabled={saving}>
                Discard
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={!dirty || Boolean(error)} loading={saving}>
              Save
            </Button>
          </footer>
        )}
      </Panel>
    </form>
  );
}

/** One switch or short control with an explanation next to it. */
export function SettingRow({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div className="min-w-0">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="mt-0.5 max-w-prose text-sm text-ink-2">
          {hint}
        </p>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}
