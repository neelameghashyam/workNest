import { extractText, isEmptyDoc, isSafeHref, type RichTextDoc, type RichTextNode } from '@worknest/shared';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMembers } from '@/features/team/api';
import { cn } from '@/lib/utils';
import type { lowlight } from './highlight';

type Highlight = ReturnType<typeof lowlight.highlight>;
type TokenNode = Highlight['children'][number];

const renderTokens = (nodes: TokenNode[]): ReactNode =>
  nodes.map((node, i) =>
    node.type === 'element' ? (
      <span key={i} className={(node.properties.className as string[] | undefined)?.join(' ')}>
        {renderTokens(node.children as TokenNode[])}
      </span>
    ) : node.type === 'text' ? (
      <Fragment key={i}>{node.value}</Fragment>
    ) : null,
  );

function CodeBlock({ code, language }: { code: string; language: string | null }) {
  const [tokens, setTokens] = useState<Highlight | null>(null);
  useEffect(() => {
    let active = true;
    void import('./highlight')
      .then(({ lowlight: grammar }) => {
        if (!active) return;
        setTokens(
          language && grammar.registered(language)
            ? grammar.highlight(language, code)
            : grammar.highlightAuto(code),
        );
      })
      // Plain code is a fine fallback when the highlighter cannot be downloaded.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [code, language]);
  return (
    <pre tabIndex={0}>
      <code>{tokens ? renderTokens(tokens.children) : code}</code>
    </pre>
  );
}

function MentionChip({ id, label }: { id: string; label: string }) {
  const { data: members } = useMembers();
  return <span className="mention">@{members?.find((m) => m.id === id)?.name ?? label}</span>;
}

function withMarks(node: RichTextNode): ReactNode {
  let out: ReactNode = node.text;
  for (const mark of node.marks ?? []) {
    if (mark.type === 'bold') out = <strong>{out}</strong>;
    else if (mark.type === 'italic') out = <em>{out}</em>;
    else if (mark.type === 'underline') out = <u>{out}</u>;
    else if (mark.type === 'strike') out = <s>{out}</s>;
    else if (mark.type === 'code') out = <code>{out}</code>;
    else if (mark.type === 'link' && isSafeHref(mark.attrs?.href)) {
      const { href } = mark.attrs;
      out = href.startsWith('/') ? (
        <Link to={href}>{out}</Link>
      ) : (
        <a href={href} target="_blank" rel="noopener noreferrer nofollow">
          {out}
        </a>
      );
    }
  }
  return out;
}

type Toggle = (path: number[]) => void;

function renderNode(node: RichTextNode, path: number[], onToggle?: Toggle): ReactNode {
  const key = path.at(-1);
  const attrs = node.attrs ?? {};
  const children = node.content?.map((child, i) => renderNode(child, [...path, i], onToggle));
  switch (node.type) {
    case 'text':
      return <Fragment key={key}>{withMarks(node)}</Fragment>;
    case 'paragraph':
      return <p key={key}>{children ?? <br />}</p>;
    case 'heading': {
      // Documents sit below the page and panel titles, so their headings start two levels down.
      const level = Number(attrs.level);
      const Tag = `h${level + 2}` as 'h3' | 'h4' | 'h5';
      return (
        <Tag key={key} className={`rt-h${level}`}>
          {children}
        </Tag>
      );
    }
    case 'hardBreak':
      return <br key={key} />;
    case 'horizontalRule':
      return <hr key={key} />;
    case 'blockquote':
      return <blockquote key={key}>{children}</blockquote>;
    case 'bulletList':
      return <ul key={key}>{children}</ul>;
    case 'orderedList':
      return (
        <ol key={key} start={Number(attrs.start ?? 1)}>
          {children}
        </ol>
      );
    case 'listItem':
      return <li key={key}>{children}</li>;
    case 'taskList':
      return (
        <ul key={key} data-type="taskList">
          {children}
        </ul>
      );
    case 'taskItem':
      return (
        <li key={key} data-checked={attrs.checked === true}>
          <label>
            <input
              type="checkbox"
              checked={attrs.checked === true}
              disabled={!onToggle}
              aria-label={extractText({ type: 'doc', content: node.content?.slice(0, 1) ?? [] })}
              onChange={() => onToggle?.(path)}
            />
          </label>
          <div>{children}</div>
        </li>
      );
    case 'codeBlock':
      return (
        <CodeBlock
          key={key}
          language={typeof attrs.language === 'string' ? attrs.language : null}
          code={node.content?.map((c) => c.text ?? '').join('') ?? ''}
        />
      );
    case 'image':
      return (
        <a key={key} href={String(attrs.src)} target="_blank" rel="noopener" className="rt-image">
          <img src={String(attrs.src)} alt={String(attrs.alt ?? '')} loading="lazy" />
        </a>
      );
    case 'mention':
      return <MentionChip key={key} id={String(attrs.id)} label={String(attrs.label)} />;
    case 'table':
      return (
        <div key={key} className="overflow-x-auto">
          <table>
            <tbody>{children}</tbody>
          </table>
        </div>
      );
    case 'tableRow':
      return <tr key={key}>{children}</tr>;
    case 'tableHeader':
    case 'tableCell': {
      const Cell = node.type === 'tableHeader' ? 'th' : 'td';
      return (
        <Cell key={key} colSpan={Number(attrs.colspan ?? 1)} rowSpan={Number(attrs.rowspan ?? 1)}>
          {children}
        </Cell>
      );
    }
    default:
      return null;
  }
}

/** Turns a stored document into React elements. No HTML strings are involved. */
export function RichTextRenderer({ doc, onToggleTask }: { doc: RichTextDoc; onToggleTask?: Toggle }) {
  return <>{doc.content.map((node, i) => renderNode(node, [i], onToggleTask))}</>;
}

export function toggleTask(doc: RichTextDoc, path: number[]): RichTextDoc {
  const copy = structuredClone(doc);
  let node: RichTextNode | undefined = copy;
  for (const index of path) node = node?.content?.[index];
  if (node?.type === 'taskItem') node.attrs = { ...node.attrs, checked: node.attrs?.checked !== true };
  return copy;
}

/** A formatted document for reading. With `onChange`, its checklists can be ticked in place. */
export function ReadOnlyRichText({
  doc,
  onChange,
  empty = null,
  className,
}: {
  doc: RichTextDoc | null;
  onChange?: (doc: RichTextDoc) => void;
  empty?: ReactNode;
  className?: string;
}) {
  if (!doc || isEmptyDoc(doc)) return <>{empty}</>;
  return (
    <div className={cn('rich-text', className)}>
      <RichTextRenderer
        doc={doc}
        {...(onChange ? { onToggleTask: (path: number[]) => onChange(toggleTask(doc, path)) } : {})}
      />
    </div>
  );
}

/** The first lines of a document as plain text. */
export function RichTextPreview({ doc, className }: { doc: RichTextDoc | null; className?: string }) {
  const text = extractText(doc);
  if (!text) return null;
  return <p className={cn('line-clamp-2 text-sm text-ink-2', className)}>{text.slice(0, 400)}</p>;
}
