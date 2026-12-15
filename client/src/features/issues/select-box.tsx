import type { Selection } from '@/lib/use-selection';
import { Checkbox } from '@/components/ui/controls';

/** Checkbox of one issue. With Shift it covers everything since the last one. */
export function SelectBox({ id, label, selection }: { id: string; label: string; selection: Selection }) {
  return (
    <Checkbox
      aria-label={`Select ${label}`}
      checked={selection.ids.has(id)}
      // Shift would select the text in between.
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      onClick={(event) => selection.toggle(id, event.shiftKey)}
      // Reaches a finger more easily than the box alone.
      className="relative after:absolute after:-inset-2.5 after:content-['']"
    />
  );
}
