import {
  Code,
  Heading1,
  Heading2,
  Heading3,
  ImageIcon,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Table,
  TextQuote,
} from 'lucide-react';
import type { SuggestItem } from './slash-command-menu';

export const slashCommands = (pickImage: () => void): SuggestItem[] => [
  {
    id: 'text',
    label: 'Text',
    icon: <Pilcrow />,
    keywords: 'paragraph plain',
    run: (e, range) => e.chain().focus().deleteRange(range).setParagraph().run(),
  },
  ...([1, 2, 3] as const).map((level) => ({
    id: `h${level}`,
    label: `Heading ${level}`,
    hint: '#'.repeat(level),
    icon: [<Heading1 key={1} />, <Heading2 key={2} />, <Heading3 key={3} />][level - 1],
    keywords: `title h${level}`,
    run: ((e, range) =>
      e.chain().focus().deleteRange(range).setHeading({ level }).run()) satisfies SuggestItem['run'],
  })),
  {
    id: 'bullets',
    label: 'Bulleted list',
    hint: '-',
    icon: <List />,
    keywords: 'unordered points',
    run: (e, range) => e.chain().focus().deleteRange(range).toggleBulletList().run(),
  },
  {
    id: 'numbers',
    label: 'Numbered list',
    hint: '1.',
    icon: <ListOrdered />,
    keywords: 'ordered steps',
    run: (e, range) => e.chain().focus().deleteRange(range).toggleOrderedList().run(),
  },
  {
    id: 'checklist',
    label: 'Checklist',
    hint: '[ ]',
    icon: <ListChecks />,
    keywords: 'task todo checkbox',
    run: (e, range) => e.chain().focus().deleteRange(range).toggleTaskList().run(),
  },
  {
    id: 'quote',
    label: 'Quote',
    hint: '>',
    icon: <TextQuote />,
    keywords: 'blockquote',
    run: (e, range) => e.chain().focus().deleteRange(range).toggleBlockquote().run(),
  },
  {
    id: 'code',
    label: 'Code block',
    hint: '```',
    icon: <Code />,
    keywords: 'snippet pre',
    run: (e, range) => e.chain().focus().deleteRange(range).toggleCodeBlock().run(),
  },
  {
    id: 'table',
    label: 'Table',
    icon: <Table />,
    keywords: 'grid rows columns',
    run: (e, range) =>
      e.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'image',
    label: 'Image',
    icon: <ImageIcon />,
    keywords: 'picture photo upload',
    run: (e, range) => {
      e.chain().focus().deleteRange(range).run();
      pickImage();
    },
  },
  {
    id: 'divider',
    label: 'Divider',
    hint: '---',
    icon: <Minus />,
    keywords: 'line rule separator',
    run: (e, range) => e.chain().focus().deleteRange(range).setHorizontalRule().run(),
  },
];

export const matchItems = (items: SuggestItem[], query: string) => {
  const text = query.trim().toLowerCase();
  return items.filter((i) => `${i.label} ${i.keywords ?? ''}`.toLowerCase().includes(text)).slice(0, 12);
};
