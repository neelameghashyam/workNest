import { useIsMutating } from '@tanstack/react-query';
import { Check, LoaderCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { queryClient } from '@/lib/query';

/**
 * Changes appear on screen at once, so this says when they have really been stored.
 * "Saved" only shows after the server has confirmed every pending change.
 */
export function SaveStatus() {
  const pending = useIsMutating();
  const [saved, setSaved] = useState(false);
  const failed = useRef(false);
  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (event.type === 'updated' && event.action.type === 'error') failed.current = true;
      }),
    [],
  );
  useEffect(() => {
    if (pending) {
      setSaved(false);
      return () => setSaved(!failed.current);
    }
    failed.current = false;
    const timer = setTimeout(() => setSaved(false), 2500);
    return () => clearTimeout(timer);
  }, [pending]);
  return (
    <span role="status" className="flex items-center gap-1.5 text-xs text-ink-3">
      {pending ? (
        <>
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Saving
        </>
      ) : (
        saved && (
          <>
            <Check className="size-3.5" aria-hidden /> Saved
          </>
        )
      )}
    </span>
  );
}
