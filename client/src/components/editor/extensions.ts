import { attachmentContentPath, isSafeHref, type RichTextDoc } from '@worknest/shared';
import type { Extensions, JSONContent } from '@tiptap/core';
import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight';
import { Image } from '@tiptap/extension-image';
import { Link } from '@tiptap/extension-link';
import { Placeholder } from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import { TaskItem } from '@tiptap/extension-task-item';
import { TaskList } from '@tiptap/extension-task-list';
import { Underline } from '@tiptap/extension-underline';
import { StarterKit } from '@tiptap/starter-kit';
import { lowlight } from './highlight';

/** Images always point at an uploaded attachment. Pasted data URLs and remote images are never kept. */
export const AttachmentImage = Image.extend({
  addAttributes() {
    return {
      attachmentId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-attachment-id'),
        renderHTML: ({ attachmentId }) => ({ 'data-attachment-id': String(attachmentId) }),
      },
      src: {
        default: null,
        parseHTML: (el: HTMLElement) => attachmentContentPath(el.getAttribute('data-attachment-id') ?? ''),
      },
      alt: { default: null },
      title: { default: null },
    };
  },
  parseHTML: () => [{ tag: 'img[data-attachment-id]' }],
  addInputRules: () => [],
});

export const baseExtensions = (placeholder: string): Extensions => [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, codeBlock: false, link: false, underline: false }),
  Underline,
  Link.configure({
    openOnClick: false,
    defaultProtocol: 'https',
    isAllowedUri: (url) => isSafeHref(url),
    HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer nofollow' },
  }),
  CodeBlockLowlight.configure({ lowlight, enableTabIndentation: true }),
  TaskList,
  TaskItem.configure({
    nested: true,
    a11y: { checkboxLabel: (node) => node.textContent || 'Checklist item' },
  }),
  TableKit.configure({ table: { resizable: true } }),
  AttachmentImage,
  Placeholder.configure({ placeholder }),
];

export const toDoc = (json: JSONContent) => json as RichTextDoc;
