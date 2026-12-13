import type { Attachment, RichTextDoc } from '@worknest/shared';
import { lazy, Suspense } from 'react';
import { Skeleton } from '@/components/ui/surface';

export interface RichTextEditorProps {
  /** Starting content. Give the editor a new `key` to load something else. */
  value: RichTextDoc | null;
  /** Receives `null` when nothing meaningful is left. */
  onChange: (doc: RichTextDoc | null) => void;
  label: string;
  placeholder?: string;
  /** What uploaded images belong to. */
  owner?: { issueId?: string; projectId?: string };
  onUpload?: (attachment: Attachment) => void;
  /** Ctrl or ⌘ with Enter. */
  onSubmit?: () => void;
  compact?: boolean;
  autoFocus?: boolean;
  className?: string;
}

const EditorCore = lazy(() => import('./editor-core'));

/** The one editor for all long text. Its code is only downloaded when someone starts writing. */
export function RichTextEditor(props: RichTextEditorProps) {
  return (
    <Suspense
      fallback={
        <div
          role="status"
          aria-label="Loading editor"
          className={`rounded-md border border-line-strong bg-surface ${props.compact ? 'h-28' : 'h-42'}`}
        >
          <div className="border-b border-line p-2.5">
            <Skeleton className="h-4 w-56" />
          </div>
        </div>
      }
    >
      <EditorCore {...props} />
    </Suspense>
  );
}
