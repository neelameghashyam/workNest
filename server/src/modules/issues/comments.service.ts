import {
  canDeleteComment,
  canEditComment,
  isEmptyDoc,
  type Comment,
  type MemberRecord,
  type RichTextDoc,
} from '@worknest/shared';
import type { AppContext } from '../../context';
import type { Transaction } from '../../integrations/storage/transaction';
import { newId } from '../../lib/crypto';
import { badRequest, forbidden, notFound, versionConflict } from '../../lib/errors';
import { recordActivity } from '../activity/activity.service';
import { issueLink, notify } from '../notifications/notifications.service';
import { requireOpenProject } from '../projects/projects.service';
import { findIssue } from './issues.queries';
import { notifyMentions } from './issues.service';

export function listComments(ctx: AppContext, idOrKey: string): Comment[] {
  const issue = findIssue(ctx.storage, idOrKey);
  return ctx.storage
    .all('comments')
    .filter((c) => c.issueId === issue.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function requireContent(body: RichTextDoc) {
  if (isEmptyDoc(body)) throw badRequest('Write something first', 'EMPTY_COMMENT');
}

export function addComment(
  ctx: AppContext,
  actor: MemberRecord,
  idOrKey: string,
  body: RichTextDoc,
): Promise<Comment> {
  requireContent(body);
  return ctx.storage.transact('add comment', (tx) => {
    const issue = findIssue(tx, idOrKey);
    requireOpenProject(tx, issue.projectId);
    const earlier = tx
      .all('comments')
      .filter((c) => c.issueId === issue.id)
      .map((c) => c.authorId);
    const comment = tx.put('comments', {
      id: newId('cmt'),
      issueId: issue.id,
      authorId: actor.id,
      body,
      createdAt: tx.now,
      editedAt: null,
      version: 1,
    });
    recordActivity(tx, {
      actorId: actor.id,
      type: 'COMMENT_ADDED',
      summary: `commented on ${issue.key}`,
      issue,
    });
    // Someone who was mentioned gets that notification only, not a second one for the same comment.
    const mentioned = notifyMentions(tx, actor, issue, [body]);
    const followers = [issue.assigneeId, issue.reporterId, ...earlier];
    notify(
      tx,
      followers.filter((id) => id !== null && !mentioned.includes(id)),
      {
        type: 'COMMENT',
        title: `${actor.name} commented on ${issue.key}`,
        detail: issue.title,
        link: issueLink(issue),
        issueId: issue.id,
        actorId: actor.id,
      },
    );
    return comment;
  });
}

function open(tx: Transaction, id: string) {
  const comment = tx.get('comments', id);
  if (!comment) throw notFound('Comment');
  const issue = findIssue(tx, comment.issueId);
  requireOpenProject(tx, issue.projectId);
  return { comment, issue };
}

export function editComment(
  ctx: AppContext,
  actor: MemberRecord,
  id: string,
  input: { body: RichTextDoc; version: number },
): Promise<Comment> {
  requireContent(input.body);
  return ctx.storage.transact('edit comment', (tx) => {
    const { comment, issue } = open(tx, id);
    if (!canEditComment(actor, comment)) throw forbidden('You can only edit your own comments');
    if (comment.version !== input.version) throw versionConflict('This comment');
    const next = tx.put('comments', {
      ...comment,
      body: input.body,
      editedAt: tx.now,
      version: comment.version + 1,
    });
    recordActivity(tx, {
      actorId: actor.id,
      type: 'COMMENT_EDITED',
      summary: `edited a comment on ${issue.key}`,
      issue,
    });
    notifyMentions(tx, actor, issue, [input.body], [comment.body]);
    return next;
  });
}

export function deleteComment(ctx: AppContext, actor: MemberRecord, id: string): Promise<void> {
  return ctx.storage.transact('delete comment', (tx) => {
    const { comment, issue } = open(tx, id);
    if (!canDeleteComment(actor, comment)) throw forbidden('You can only delete your own comments');
    tx.delete('comments', id);
    recordActivity(tx, {
      actorId: actor.id,
      type: 'COMMENT_DELETED',
      summary: `deleted a comment on ${issue.key}`,
      issue,
    });
  });
}
