import {
  canDeleteComment,
  canEditComment,
  type Comment,
  type IssueDetail,
  type RichTextDoc,
} from '@worknest/shared';
import { useState } from 'react';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { ReadOnlyRichText, RichTextEditor } from '@/components/editor';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Tip } from '@/components/ui/menu';
import { ErrorState, SkeletonRows } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { formatDateTime, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  clearUnsentComment,
  isPendingComment,
  useAddComment,
  useComments,
  useDeleteComment,
  useEditComment,
  useUnsentComment,
} from './api';

function CommentForm({
  initial = null,
  issueId,
  action,
  busy,
  onSave,
  onCancel,
}: {
  initial?: RichTextDoc | null;
  issueId: string;
  action: string;
  busy: boolean;
  onSave: (doc: RichTextDoc) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const save = () => {
    if (draft && !busy) onSave(draft);
  };
  return (
    <div className="flex flex-col gap-2">
      <RichTextEditor
        compact
        autoFocus
        value={initial}
        onChange={setDraft}
        label="Comment"
        placeholder="Write a comment. Type @ to mention someone."
        owner={{ issueId }}
        onSubmit={save}
      />
      <div className="flex gap-2">
        <Button variant="primary" size="sm" disabled={!draft} loading={busy} onClick={save}>
          {action}
        </Button>
        <Button size="sm" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function CommentItem({ comment, disabled }: { comment: Comment; disabled: boolean }) {
  const { member } = useSession();
  const edit = useEditComment(comment.issueId);
  const remove = useDeleteComment(comment.issueId);
  const [editing, setEditing] = useState(false);
  const pending = isPendingComment(comment);
  return (
    <li className={cn('flex gap-3', pending && 'opacity-60')}>
      <MemberAvatar id={comment.authorId} size="md" tip={false} />
      <div className="min-w-0 flex-1">
        <div className="flex min-h-7 flex-wrap items-center gap-x-2 text-sm">
          <span className="font-medium">
            <MemberName id={comment.authorId} />
          </span>
          <Tip content={formatDateTime(comment.createdAt)}>
            <time dateTime={comment.createdAt} className="text-xs text-ink-3">
              {pending ? 'Saving…' : timeAgo(comment.createdAt)}
            </time>
          </Tip>
          {comment.editedAt && (
            <Tip content={`Edited ${formatDateTime(comment.editedAt)}`}>
              <span className="text-xs text-ink-3">edited</span>
            </Tip>
          )}
          {!disabled && !editing && !pending && (
            <span className="ml-auto flex gap-3 text-xs text-ink-3">
              {canEditComment(member, comment) && (
                <button
                  type="button"
                  className="hover:text-ink hover:underline"
                  onClick={() => setEditing(true)}
                >
                  Edit
                </button>
              )}
              {canDeleteComment(member, comment) && (
                <ConfirmDialog
                  trigger={
                    <button type="button" className="hover:text-danger hover:underline">
                      Delete
                    </button>
                  }
                  title="Delete this comment?"
                  description="It is removed for everyone and cannot be brought back."
                  action="Delete"
                  onConfirm={() => remove.mutateAsync(comment.id)}
                />
              )}
            </span>
          )}
        </div>
        {editing ? (
          <CommentForm
            initial={comment.body}
            issueId={comment.issueId}
            action="Save"
            busy={edit.isPending}
            onCancel={() => setEditing(false)}
            onSave={(body) =>
              edit.mutate(
                { id: comment.id, body, version: comment.version },
                { onSuccess: () => setEditing(false) },
              )
            }
          />
        ) : (
          <ReadOnlyRichText doc={comment.body} />
        )}
      </div>
    </li>
  );
}

export function IssueComments({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const { member } = useSession();
  const comments = useComments(issue.id);
  const add = useAddComment(issue.id, member.id);
  const unsent = useUnsentComment(issue.id);
  const [writing, setWriting] = useState(false);
  if (comments.error) return <ErrorState error={comments.error} onRetry={() => void comments.refetch()} />;
  if (!comments.data) return <SkeletonRows rows={2} className="px-0" />;
  return (
    <div className="flex flex-col gap-5">
      {comments.data.length > 0 && (
        <ul className="flex flex-col gap-5">
          {comments.data.map((comment) => (
            <CommentItem key={comment.id} comment={comment} disabled={disabled} />
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="flex gap-3">
          <MemberAvatar id={member.id} size="md" tip={false} />
          <div className="min-w-0 flex-1">
            {writing || unsent ? (
              <CommentForm
                // A comment that could not be saved comes back into the field.
                key={unsent ? 'unsent' : 'new'}
                initial={unsent}
                issueId={issue.id}
                action="Comment"
                busy={false}
                onCancel={() => {
                  setWriting(false);
                  clearUnsentComment(issue.id);
                }}
                onSave={(body) => {
                  setWriting(false);
                  add.mutate(body);
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setWriting(true)}
                className="h-9 w-full rounded-md border border-line-strong bg-surface px-3 text-left text-sm text-ink-3 hover:bg-sunken"
              >
                Add a comment…
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
