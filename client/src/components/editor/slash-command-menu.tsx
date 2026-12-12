import type { Editor, Range } from '@tiptap/core';
import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { cn } from '@/lib/utils';

export interface SuggestItem {
  id: string;
  label: string;
  hint?: string;
  icon: ReactNode;
  keywords?: string;
  run: (editor: Editor, range: Range) => void;
}
export interface SuggestMenuHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}

/** The list shown while typing "/" or "@". The editor keeps focus and forwards its key presses here. */
export function SlashCommandMenu({
  items,
  label,
  style,
  onPick,
  ref,
}: {
  items: SuggestItem[];
  label: string;
  style: React.CSSProperties;
  onPick: (item: SuggestItem) => void;
  ref: Ref<SuggestMenuHandle>;
}) {
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const current = Math.min(active, items.length - 1);

  useEffect(() => setActive(0), [items]);
  useEffect(() => {
    list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  useImperativeHandle(
    ref,
    () => ({
      onKeyDown: (event) => {
        if (!items.length) return false;
        if (event.key === 'ArrowDown') setActive((current + 1) % items.length);
        else if (event.key === 'ArrowUp') setActive((current - 1 + items.length) % items.length);
        else if (event.key === 'Enter' || event.key === 'Tab') onPick(items[current]!);
        else return false;
        return true;
      },
    }),
    [items, current, onPick],
  );

  if (!items.length) return null;
  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      style={style}
      className="absolute z-50 max-h-72 w-60 overflow-y-auto rounded-md border border-line bg-raised p-1 shadow-pop"
    >
      {items.map((item, i) => (
        <div
          key={item.id}
          role="option"
          aria-selected={i === current}
          // Keeps the cursor in the editor.
          onMouseDown={(e) => e.preventDefault()}
          onMouseMove={() => setActive(i)}
          onClick={() => onPick(item)}
          className={cn(
            'flex cursor-pointer items-center gap-2.5 rounded-sm px-2 py-1.5 text-sm [&_svg]:size-4 [&_svg]:text-ink-3',
            i === current && 'bg-sunken',
          )}
        >
          {item.icon}
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {item.hint && <kbd className="font-mono text-2xs text-ink-3">{item.hint}</kbd>}
        </div>
      ))}
    </div>
  );
}
