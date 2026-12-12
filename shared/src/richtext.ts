import { z } from 'zod';

export interface RichTextMark {
  type: string;
  attrs?: Record<string, unknown>;
}
export interface RichTextNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  marks?: RichTextMark[];
  text?: string;
}
export interface RichTextDoc extends RichTextNode {
  type: 'doc';
  content: RichTextNode[];
}

const MAX_DEPTH = 24;
const MAX_NODES = 8000;
const MAX_TEXT = 100_000;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export const attachmentContentPath = (id: string) => `/api/v1/attachments/${id}/content`;

export const emptyDoc = (): RichTextDoc => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export function textDoc(text: string): RichTextDoc {
  return {
    type: 'doc',
    content: text
      .split(/\n+/)
      .map((line) =>
        line.trim() ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : { type: 'paragraph' },
      ),
  };
}

export function isSafeHref(href: unknown): href is string {
  if (typeof href !== 'string' || href.length > 2048) return false;
  // Browsers ignore control characters and whitespace inside a scheme, so strip them before checking it.
  // eslint-disable-next-line no-control-regex
  const compact = href.replace(/[\u0000- \u007f-\u009f]/g, '');
  if (compact.startsWith('//') || compact.includes('\\')) return false;
  return /^(https?:|mailto:|\/|#)/i.test(compact);
}

const intIn = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : fallback;

const shortText = (value: unknown, max = 200) => (typeof value === 'string' ? value.slice(0, max) : null);

type AttrCleaner = (attrs: Record<string, unknown>) => Record<string, unknown> | undefined | null;
const noAttrs: AttrCleaner = () => undefined;

const cellAttrs: AttrCleaner = (a) => ({
  colspan: intIn(a.colspan, 1, 50, 1),
  rowspan: intIn(a.rowspan, 1, 200, 1),
  colwidth:
    Array.isArray(a.colwidth) && a.colwidth.length <= 50 && a.colwidth.every((w) => typeof w === 'number')
      ? a.colwidth
      : null,
});

/** Allowlist of node types. A cleaner returning `null` removes the node. */
const NODES: Record<string, AttrCleaner> = {
  paragraph: noAttrs,
  text: noAttrs,
  hardBreak: noAttrs,
  horizontalRule: noAttrs,
  blockquote: noAttrs,
  bulletList: noAttrs,
  listItem: noAttrs,
  taskList: noAttrs,
  table: noAttrs,
  tableRow: noAttrs,
  tableHeader: cellAttrs,
  tableCell: cellAttrs,
  orderedList: (a) => ({ start: intIn(a.start, 0, 100_000, 1) }),
  heading: (a) => ({ level: intIn(a.level, 1, 3, 3) }),
  taskItem: (a) => ({ checked: a.checked === true }),
  codeBlock: (a) => ({
    language: typeof a.language === 'string' && /^[a-z0-9+#-]{1,30}$/i.test(a.language) ? a.language : null,
  }),
  image: (a) => {
    if (typeof a.attachmentId !== 'string' || !ID_PATTERN.test(a.attachmentId)) return null;
    return {
      attachmentId: a.attachmentId,
      src: attachmentContentPath(a.attachmentId),
      alt: shortText(a.alt),
      title: shortText(a.title),
    };
  },
  mention: (a) => {
    if (typeof a.id !== 'string' || !ID_PATTERN.test(a.id)) return null;
    return { id: a.id, label: shortText(a.label, 100) ?? '' };
  },
};

const MARKS: Record<string, AttrCleaner> = {
  bold: noAttrs,
  italic: noAttrs,
  underline: noAttrs,
  strike: noAttrs,
  code: noAttrs,
  link: (a) =>
    isSafeHref(a.href)
      ? { href: a.href.trim(), target: '_blank', rel: 'noopener noreferrer nofollow' }
      : null,
};

export class RichTextError extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Rebuilds a document from scratch using only allowlisted nodes, marks and attributes.
 * Unknown parts are dropped; oversized or malformed documents are rejected.
 */
export function sanitizeRichText(input: unknown): RichTextDoc {
  if (!isRecord(input) || input.type !== 'doc') throw new RichTextError('Not a rich text document');
  const budget = { nodes: 0, text: 0 };

  const cleanMarks = (raw: unknown): RichTextMark[] => {
    if (!Array.isArray(raw)) return [];
    const marks: RichTextMark[] = [];
    for (const mark of raw.slice(0, 10)) {
      if (!isRecord(mark) || typeof mark.type !== 'string' || !Object.hasOwn(MARKS, mark.type)) continue;
      const attrs = MARKS[mark.type]!(isRecord(mark.attrs) ? mark.attrs : {});
      if (attrs === null) continue;
      marks.push(attrs ? { type: mark.type, attrs } : { type: mark.type });
    }
    return marks;
  };

  const cleanChildren = (raw: unknown, depth: number): RichTextNode[] => {
    if (!Array.isArray(raw)) return [];
    if (depth > MAX_DEPTH) throw new RichTextError('Content is nested too deeply');
    const out: RichTextNode[] = [];
    for (const node of raw) {
      if (!isRecord(node) || typeof node.type !== 'string' || !Object.hasOwn(NODES, node.type)) continue;
      if (++budget.nodes > MAX_NODES) throw new RichTextError('Content has too many elements');
      if (node.type === 'text') {
        if (typeof node.text !== 'string' || node.text === '') continue;
        budget.text += node.text.length;
        if (budget.text > MAX_TEXT) throw new RichTextError('Content is too long');
        const marks = cleanMarks(node.marks);
        out.push(marks.length ? { type: 'text', text: node.text, marks } : { type: 'text', text: node.text });
        continue;
      }
      const attrs = NODES[node.type]!(isRecord(node.attrs) ? node.attrs : {});
      if (attrs === null) continue;
      const clean: RichTextNode = { type: node.type };
      if (attrs) clean.attrs = attrs;
      const content = cleanChildren(node.content, depth + 1);
      if (content.length) clean.content = content;
      out.push(clean);
    }
    return out;
  };

  const content = cleanChildren(input.content, 1);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

export const richTextSchema = z.unknown().transform((value, ctx): RichTextDoc => {
  try {
    return sanitizeRichText(value);
  } catch (error) {
    ctx.addIssue({
      code: 'custom',
      message: error instanceof RichTextError ? error.message : 'Invalid content',
    });
    return z.NEVER;
  }
});

function walk(node: RichTextNode, visit: (node: RichTextNode) => void) {
  visit(node);
  node.content?.forEach((child) => walk(child, visit));
}

const BLOCKS = new Set([
  'paragraph',
  'heading',
  'codeBlock',
  'listItem',
  'taskItem',
  'tableCell',
  'tableHeader',
]);

export function extractText(doc: RichTextDoc | null | undefined): string {
  if (!doc) return '';
  let out = '';
  walk(doc, (node) => {
    if (BLOCKS.has(node.type) && out && !out.endsWith(' ')) out += ' ';
    if (node.type === 'text') out += node.text ?? '';
    else if (node.type === 'mention') out += `@${String(node.attrs?.label ?? '')}`;
    else if (node.type === 'hardBreak') out += ' ';
  });
  return out.replace(/\s+/g, ' ').trim();
}

export function isEmptyDoc(doc: RichTextDoc | null | undefined): boolean {
  if (!doc) return true;
  let found = false;
  walk(doc, (node) => {
    if (
      node.type === 'text'
        ? node.text?.trim()
        : ['image', 'mention', 'horizontalRule', 'table'].includes(node.type)
    )
      found = true;
  });
  return !found;
}

function collect(doc: RichTextDoc | null | undefined, type: string, attr: string): string[] {
  const values = new Set<string>();
  if (doc)
    walk(doc, (node) => {
      if (node.type === type && typeof node.attrs?.[attr] === 'string') values.add(node.attrs[attr]);
    });
  return [...values];
}

export const extractMentions = (doc: RichTextDoc | null | undefined) => collect(doc, 'mention', 'id');
export const extractAttachmentIds = (doc: RichTextDoc | null | undefined) =>
  collect(doc, 'image', 'attachmentId');
