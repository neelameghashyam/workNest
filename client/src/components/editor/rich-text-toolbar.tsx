import { isSafeHref } from '@worknest/shared';
import { useEditorState, type Editor } from '@tiptap/react';
import {
  Bold,
  ChevronDown,
  Code,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Redo2,
  SquareCode,
  Strikethrough,
  Table,
  TextQuote,
  Underline,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { Toolbar } from 'radix-ui';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tip,
} from '@/components/ui/menu';
import { cn } from '@/lib/utils';
import { LANGUAGES } from './highlight';

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
const keys = (combo: string) =>
  combo.replace('Mod', isMac ? '⌘' : 'Ctrl').replace('Shift', isMac ? '⇧' : 'Shift');

const tool =
  'inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-sm px-1.5 text-sm text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-40 aria-pressed:bg-accent-soft aria-pressed:text-accent-ink [&_svg]:size-4';

function ToolButton({
  icon: Icon,
  label,
  shortcut,
  pressed,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Tip content={shortcut ? `${label} (${keys(shortcut)})` : label}>
      <Toolbar.Button
        type="button"
        aria-label={label}
        {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
        disabled={disabled ?? false}
        // The selection must survive the click.
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={tool}
      >
        <Icon aria-hidden />
      </Toolbar.Button>
    </Tip>
  );
}

const Divider = () => <Toolbar.Separator className="mx-1 h-4 w-px shrink-0 bg-line" />;

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current = editor.getAttributes('link').href as string | undefined;
  const [url, setUrl] = useState(current ?? '');
  const [error, setError] = useState(false);
  const apply = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const text = url.trim();
    const href = /^([a-z][a-z0-9+.-]*:|\/|#)/i.test(text) ? text : `https://${text}`;
    if (!text || !isSafeHref(href)) return setError(true);
    const chain = editor.chain().focus().extendMarkRange('link');
    if (editor.state.selection.empty && !current)
      chain.insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href } }] }).run();
    else chain.setLink({ href }).run();
    onDone();
  };
  return (
    <form onSubmit={apply} className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input
          autoFocus
          aria-label="Link address"
          aria-invalid={error}
          placeholder="Paste or type a link"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setError(false);
          }}
        />
        <Button type="submit" variant="primary">
          Apply
        </Button>
      </div>
      {error && <p className="text-xs text-danger">Enter a web address, like example.com</p>}
      {current && (
        <button
          type="button"
          className="self-start text-sm text-danger hover:underline"
          onClick={() => {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
            onDone();
          }}
        >
          Remove link
        </button>
      )}
    </form>
  );
}

interface ToolbarProps {
  editor: Editor;
  /** Leaves out tables, undo and redo. Used for comments. */
  compact?: boolean;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
  onPickImage: () => void;
}

export function RichTextToolbar({ editor, compact, linkOpen, onLinkOpenChange, onPickImage }: ToolbarProps) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      heading: ([1, 2, 3] as const).find((level) => e.isActive('heading', { level })) ?? 0,
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      bulletList: e.isActive('bulletList'),
      orderedList: e.isActive('orderedList'),
      taskList: e.isActive('taskList'),
      blockquote: e.isActive('blockquote'),
      codeBlock: e.isActive('codeBlock'),
      language: (e.getAttributes('codeBlock').language as string | null) ?? '',
      link: e.isActive('link'),
      table: e.isActive('table'),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const run = () => editor.chain().focus();
  // Radix returns focus to the trigger; after a formatting choice it belongs in the text.
  const backToText = (event: Event) => {
    event.preventDefault();
    editor.commands.focus();
  };
  return (
    <Toolbar.Root
      aria-label="Formatting"
      className="flex items-center gap-0.5 overflow-x-auto border-b border-line px-1.5 py-1 [scrollbar-width:none]"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Toolbar.Button type="button" className={cn(tool, 'px-2')} aria-label="Text style">
            {s.heading ? `Heading ${s.heading}` : 'Text'}
            <ChevronDown className="size-3.5!" aria-hidden />
          </Toolbar.Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" onCloseAutoFocus={backToText}>
          <DropdownMenuItem onSelect={() => run().setParagraph().run()}>Text</DropdownMenuItem>
          {([1, 2, 3] as const).map((level) => (
            <DropdownMenuItem
              key={level}
              className={cn('font-semibold', level === 1 && 'text-xl', level === 2 && 'text-lg')}
              onSelect={() => run().setHeading({ level }).run()}
            >
              Heading {level}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Divider />
      <ToolButton
        icon={Bold}
        label="Bold"
        shortcut="Mod+B"
        pressed={s.bold}
        onClick={() => run().toggleBold().run()}
      />
      <ToolButton
        icon={Italic}
        label="Italic"
        shortcut="Mod+I"
        pressed={s.italic}
        onClick={() => run().toggleItalic().run()}
      />
      <ToolButton
        icon={Underline}
        label="Underline"
        shortcut="Mod+U"
        pressed={s.underline}
        onClick={() => run().toggleUnderline().run()}
      />
      <ToolButton
        icon={Strikethrough}
        label="Strikethrough"
        shortcut="Mod+Shift+S"
        pressed={s.strike}
        onClick={() => run().toggleStrike().run()}
      />
      <ToolButton
        icon={Code}
        label="Inline code"
        shortcut="Mod+E"
        pressed={s.code}
        onClick={() => run().toggleCode().run()}
      />
      <Popover open={linkOpen} onOpenChange={onLinkOpenChange}>
        <Tip content={linkOpen ? null : `Link (${keys('Mod+K')})`}>
          <PopoverTrigger asChild>
            <Toolbar.Button type="button" aria-label="Link" aria-pressed={s.link} className={tool}>
              <Link2 aria-hidden />
            </Toolbar.Button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent className="w-80" onCloseAutoFocus={backToText}>
          <LinkForm editor={editor} onDone={() => onLinkOpenChange(false)} />
        </PopoverContent>
      </Popover>
      <Divider />
      <ToolButton
        icon={List}
        label="Bulleted list"
        shortcut="Mod+Shift+8"
        pressed={s.bulletList}
        onClick={() => run().toggleBulletList().run()}
      />
      <ToolButton
        icon={ListOrdered}
        label="Numbered list"
        shortcut="Mod+Shift+7"
        pressed={s.orderedList}
        onClick={() => run().toggleOrderedList().run()}
      />
      <ToolButton
        icon={ListChecks}
        label="Checklist"
        shortcut="Mod+Shift+9"
        pressed={s.taskList}
        onClick={() => run().toggleTaskList().run()}
      />
      <Divider />
      <ToolButton
        icon={TextQuote}
        label="Quote"
        shortcut="Mod+Shift+B"
        pressed={s.blockquote}
        onClick={() => run().toggleBlockquote().run()}
      />
      <ToolButton
        icon={SquareCode}
        label="Code block"
        pressed={s.codeBlock}
        onClick={() => run().toggleCodeBlock().run()}
      />
      {s.codeBlock && (
        <select
          aria-label="Code language"
          value={s.language}
          onChange={(e) =>
            run()
              .updateAttributes('codeBlock', { language: e.target.value || null })
              .run()
          }
          className="h-7 rounded-sm bg-transparent px-1 text-xs text-ink-2 hover:bg-sunken"
        >
          <option value="">Detect language</option>
          {LANGUAGES.map((language) => (
            <option key={language}>{language}</option>
          ))}
        </select>
      )}
      <ToolButton icon={ImageIcon} label="Image" onClick={onPickImage} />
      {!compact && !s.table && (
        <ToolButton
          icon={Table}
          label="Table"
          onClick={() => run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
      )}
      {s.table && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Toolbar.Button
              type="button"
              className={cn(tool, 'bg-accent-soft text-accent-ink')}
              aria-label="Table options"
            >
              <Table aria-hidden />
              <ChevronDown className="size-3.5!" aria-hidden />
            </Toolbar.Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" onCloseAutoFocus={backToText}>
            <DropdownMenuItem onSelect={() => run().addRowBefore().run()}>Insert row above</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run().addRowAfter().run()}>Insert row below</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run().addColumnBefore().run()}>
              Insert column left
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run().addColumnAfter().run()}>
              Insert column right
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => run().toggleHeaderRow().run()}>
              Toggle header row
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run().deleteRow().run()}>Delete row</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => run().deleteColumn().run()}>Delete column</DropdownMenuItem>
            <DropdownMenuItem danger onSelect={() => run().deleteTable().run()}>
              Delete table
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {!compact && (
        <>
          <Divider />
          <ToolButton
            icon={Undo2}
            label="Undo"
            shortcut="Mod+Z"
            disabled={!s.canUndo}
            onClick={() => run().undo().run()}
          />
          <ToolButton
            icon={Redo2}
            label="Redo"
            shortcut="Mod+Shift+Z"
            disabled={!s.canRedo}
            onClick={() => run().redo().run()}
          />
        </>
      )}
    </Toolbar.Root>
  );
}
