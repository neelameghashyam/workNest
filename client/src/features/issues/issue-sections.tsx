import {
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_TYPES,
  canDeleteAttachment,
  INLINE_IMAGE_TYPES,
  type IssueDetail,
  type IssueRef,
  type IssueRelation,
  type LinkType,
} from '@worknest/shared';
import { Download, FileText, LoaderCircle, Plus, Trash2, Unlink } from 'lucide-react';
import { useRef, useState, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { PriorityGlyph, StatusGlyph, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar, MemberName } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Progress } from '@/components/ui/surface';
import { useConfig, useSession } from '@/features/auth/session';
import { formatBytes, plural, timeAgo } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  useCreateIssue,
  useDeleteAttachment,
  useIssues,
  useLinkIssue,
  useUnlinkIssue,
  useUploadAttachment,
} from './api';
import { IssueLink } from './issue-link';

function Section({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-1 flex min-h-7 items-center justify-between gap-3">
        <h2 className="text-base">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

function IssueRow({ issue, action }: { issue: IssueRef; action?: ReactNode }) {
  const { statusLabels, priorityLabels } = useConfig();
  return (
    <li className="group flex h-9 items-center gap-2.5 border-b border-line px-2.5 text-sm last:border-0 hover:bg-sunken/60">
      <TypeIcon type={issue.type} label />
      <span className="font-mono text-xs text-ink-3">{issue.key}</span>
      <IssueLink
        issueKey={issue.key}
        className={cn('min-w-0 flex-1 truncate hover:underline', issue.status === 'DONE' && 'text-ink-3')}
      >
        {issue.title}
      </IssueLink>
      <span className="sr-only">{priorityLabels[issue.priority]}</span>
      <PriorityGlyph priority={issue.priority} />
      <span className="sr-only">{statusLabels[issue.status]}</span>
      <StatusGlyph status={issue.status} />
      <MemberAvatar id={issue.assigneeId} />
      {action}
    </li>
  );
}
const rows = 'rounded-md border border-line';

export function IssueChildren({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const create = useCreateIssue();
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const { enabledTypes } = useConfig();
  const isEpic = issue.type === 'EPIC';
  const type = isEpic ? (enabledTypes.includes('TASK') ? 'TASK' : enabledTypes[0]!) : 'SUBTASK';
  if (issue.type === 'SUBTASK') return null;
  if (!enabledTypes.includes(type) && !issue.children.length) return null;
  const { done, total, points, donePoints } = issue.progress;
  const name = isEpic ? 'Issues in this epic' : 'Subtasks';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || create.isPending) return;
    create.mutate(
      { projectId: issue.projectId, parentId: issue.id, type, title },
      { onSuccess: () => setTitle('') },
    );
  };
  return (
    <Section
      title={name}
      actions={
        !disabled && (
          <Button variant="ghost" size="sm" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            <Plus /> Add
          </Button>
        )
      }
    >
      {issue.children.length > 0 && (
        <>
          <div className="mb-2 flex items-center gap-3">
            <Progress value={done} max={total} label={`${name} done`} className="flex-1" />
            <span className="tnum text-xs text-ink-3">
              {done} of {total} done
              {isEpic && points > 0 && ` · ${donePoints} of ${plural(points, 'point')}`}
            </span>
          </div>
          <ul className={rows}>
            {issue.children.map((child) => (
              <IssueRow key={child.id} issue={child} />
            ))}
          </ul>
        </>
      )}
      {adding && (
        <form onSubmit={submit} className="mt-2 flex gap-2">
          <Input
            autoFocus
            maxLength={200}
            aria-label={isEpic ? 'New issue title' : 'New subtask title'}
            placeholder={isEpic ? 'Issue title' : 'Subtask title'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Button type="submit" variant="primary" loading={create.isPending} disabled={!title.trim()}>
            Add
          </Button>
          <Button onClick={() => setAdding(false)}>Done</Button>
        </form>
      )}
    </Section>
  );
}

type Relation = 'BLOCKS' | 'BLOCKED_BY' | 'RELATES_TO' | 'DUPLICATES';
const RELATIONS: { value: Relation; label: string }[] = [
  { value: 'BLOCKS', label: 'Blocks' },
  { value: 'BLOCKED_BY', label: 'Is blocked by' },
  { value: 'RELATES_TO', label: 'Relates to' },
  { value: 'DUPLICATES', label: 'Duplicates' },
];
const relationName = ({ type, direction }: IssueRelation) => {
  if (type === 'RELATES_TO') return 'Relates to';
  if (direction === 'OUTWARD') return type === 'BLOCKS' ? 'Blocks' : 'Duplicates';
  return type === 'BLOCKS' ? 'Is blocked by' : 'Is duplicated by';
};

export function IssueLinks({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const link = useLinkIssue();
  const unlink = useUnlinkIssue();
  const [adding, setAdding] = useState(false);
  const [relation, setRelation] = useState<Relation>('RELATES_TO');
  const { data: issues = [] } = useIssues({ sort: 'updatedAt', order: 'desc' }, adding);
  const groups = Map.groupBy(issue.relations, relationName);
  const add = (otherId: string) => {
    // "Is blocked by" is the same link seen from the other side, so it is stored there.
    const ends =
      relation === 'BLOCKED_BY' ? { from: otherId, issueId: issue.id } : { from: issue.id, issueId: otherId };
    link.mutate(
      { ...ends, type: (relation === 'BLOCKED_BY' ? 'BLOCKS' : relation) satisfies LinkType },
      { onSuccess: () => setAdding(false) },
    );
  };
  return (
    <Section
      title="Linked issues"
      actions={
        !disabled && (
          <Button variant="ghost" size="sm" onClick={() => setAdding(!adding)} aria-expanded={adding}>
            <Plus /> Link
          </Button>
        )
      }
    >
      {[...groups].map(([name, relations]) => (
        <div key={name} className="mb-2.5">
          <h3 className="mb-1 text-xs font-normal text-ink-3">{name}</h3>
          <ul className={rows}>
            {relations.map((r) => (
              <IssueRow
                key={r.linkId}
                issue={r.issue}
                action={
                  !disabled && (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove link to ${r.issue.key}`}
                      disabled={unlink.isPending}
                      onClick={() => unlink.mutate({ from: issue.id, linkId: r.linkId })}
                    >
                      <Unlink />
                    </Button>
                  )
                }
              />
            ))}
          </ul>
        </div>
      ))}
      {adding && (
        <div className="flex gap-2">
          <Select
            aria-label="Kind of link"
            className="w-36 shrink-0"
            value={relation}
            onChange={setRelation}
            options={RELATIONS}
          />
          <Select
            aria-label="Issue to link"
            searchable
            value={null}
            onChange={add}
            disabled={link.isPending}
            placeholder={link.isPending ? 'Linking…' : 'Choose an issue'}
            options={issues
              .filter((i) => i.id !== issue.id)
              .map((i) => ({ value: i.id, label: `${i.key} ${i.title}`, icon: <TypeIcon type={i.type} /> }))}
          />
        </div>
      )}
    </Section>
  );
}

const ACCEPT = Object.keys(ATTACHMENT_TYPES)
  .map((ext) => `.${ext}`)
  .join(',');

export function IssueAttachments({ issue, disabled }: { issue: IssueDetail; disabled: boolean }) {
  const { member } = useSession();
  const upload = useUploadAttachment();
  const remove = useDeleteAttachment();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  const send = async (files: File[]) => {
    for (const file of files) {
      if (file.size > ATTACHMENT_MAX_BYTES) {
        toast.error(`${file.name} is larger than ${formatBytes(ATTACHMENT_MAX_BYTES)}`);
        continue;
      }
      setBusy((names) => [...names, file.name]);
      // A failed file is reported on its own and does not stop the rest.
      await upload.mutateAsync({ file, issueId: issue.id }).catch(() => undefined);
      setBusy((names) => names.filter((name) => name !== file.name));
    }
  };
  const drop = (event: DragEvent) => {
    setOver(false);
    if (disabled || !event.dataTransfer.files.length) return;
    event.preventDefault();
    void send([...event.dataTransfer.files]);
  };
  return (
    <div
      onDragOver={(e) => {
        if (disabled || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={cn('rounded-md', over && 'outline-2 outline-offset-4 outline-accent outline-dashed')}
    >
      <Section
        title="Attachments"
        actions={
          !disabled && (
            <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
              <Plus /> Add files
            </Button>
          )
        }
      >
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={ACCEPT}
          onChange={(e) => {
            void send([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        {(issue.attachments.length > 0 || busy.length > 0) && (
          <ul className={rows}>
            {issue.attachments.map((file) => {
              const url = `/api/v1/attachments/${file.id}/content`;
              const isImage = INLINE_IMAGE_TYPES.includes(file.mimeType);
              return (
                <li
                  key={file.id}
                  className="flex items-center gap-3 border-b border-line px-2.5 py-1.5 text-sm last:border-0"
                >
                  {isImage ? (
                    <img
                      src={url}
                      alt=""
                      loading="lazy"
                      className="size-8 rounded-sm border border-line object-cover"
                    />
                  ) : (
                    <span className="flex size-8 items-center justify-center rounded-sm bg-sunken">
                      <FileText className="size-4 text-ink-3" aria-hidden />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <a
                      href={isImage ? url : `${url}?download=1`}
                      {...(isImage ? { target: '_blank', rel: 'noopener' } : {})}
                      className="block truncate hover:underline"
                    >
                      {file.fileName}
                    </a>
                    <p className="truncate text-xs text-ink-3">
                      {formatBytes(file.size)} · <MemberName id={file.uploadedBy} /> ·{' '}
                      {timeAgo(file.createdAt)}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon-sm" asChild>
                    <a href={`${url}?download=1`} aria-label={`Download ${file.fileName}`}>
                      <Download />
                    </a>
                  </Button>
                  {!disabled && canDeleteAttachment(member, file) && (
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${file.fileName}`}>
                          <Trash2 />
                        </Button>
                      }
                      title={`Delete ${file.fileName}?`}
                      description="Images shown in the description or in comments disappear there as well."
                      action="Delete"
                      onConfirm={() => remove.mutateAsync(file.id)}
                    />
                  )}
                </li>
              );
            })}
            {busy.map((name) => (
              <li key={name} role="status" className="flex items-center gap-3 px-2.5 py-2 text-sm text-ink-2">
                <LoaderCircle className="size-4 animate-spin" aria-hidden /> Uploading {name}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
