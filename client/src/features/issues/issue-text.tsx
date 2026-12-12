import type { IssueDetail, RichTextDoc } from '@worknest/shared';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { ReadOnlyRichText, RichTextEditor } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { Notice } from '@/components/ui/surface';
import { ApiError, errorMessage } from '@/lib/api';
import { isDeferred } from '@/lib/query';
import { useUpdateIssue } from './api';

/** A long text of an issue: shown formatted, edited in place, with checklists that can be ticked directly. */
export function IssueText({
  issue,
  field,
  title,
  empty,
  disabled,
}: {
  issue: IssueDetail;
  field: 'description' | 'acceptanceCriteria';
  title: string;
  empty: string;
  disabled: boolean;
}) {
  const update = useUpdateIssue(true);
  const tick = useUpdateIssue();
  // What the text looked like when editing began, to notice changes made by someone else.
  const [editing, setEditing] = useState<{ base: RichTextDoc | null } | null>(null);
  const [draft, setDraft] = useState<RichTextDoc | null>(null);
  const shown = tick.isPending ? (tick.variables.patch[field] as RichTextDoc | null) : issue[field];

  const start = () => {
    setDraft(issue[field]);
    setEditing({ base: issue[field] });
    update.reset();
  };
  const save = (base: RichTextDoc | null) =>
    update.mutate(
      { issue: { ...issue, [field]: base }, patch: { [field]: draft } },
      {
        onSuccess: () => setEditing(null),
        onError: (error) => isDeferred(error) && setEditing(null),
      },
    );
  const conflict = update.error instanceof ApiError && update.error.code === 'VERSION_CONFLICT';

  return (
    <section aria-label={title}>
      <div className="mb-1.5 flex items-center gap-1">
        <h2 className="text-base">{title}</h2>
        {!editing && !disabled && shown && (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${title.toLowerCase()}`} onClick={start}>
            <Pencil />
          </Button>
        )}
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <RichTextEditor
            autoFocus
            value={editing.base}
            onChange={setDraft}
            label={title}
            owner={{ issueId: issue.id }}
            onSubmit={() => save(editing.base)}
          />
          {update.error && !isDeferred(update.error) && (
            <Notice tone="danger" className="flex flex-wrap items-center justify-between gap-2">
              {errorMessage(update.error)}
              {conflict && (
                <Button size="sm" onClick={() => save(issue[field])}>
                  Replace it with mine
                </Button>
              )}
            </Notice>
          )}
          <div className="flex gap-2">
            <Button variant="primary" loading={update.isPending} onClick={() => save(editing.base)}>
              Save
            </Button>
            <Button disabled={update.isPending} onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <ReadOnlyRichText
          doc={shown}
          {...(disabled ? {} : { onChange: (doc) => tick.mutate({ issue, patch: { [field]: doc } }) })}
          empty={
            disabled ? (
              <p className="text-sm text-ink-3">None</p>
            ) : (
              <button
                type="button"
                onClick={start}
                className="w-full rounded-md border border-dashed border-line-strong px-3 py-2.5 text-left text-sm text-ink-3 hover:bg-sunken"
              >
                {empty}
              </button>
            )
          }
        />
      )}
    </section>
  );
}
