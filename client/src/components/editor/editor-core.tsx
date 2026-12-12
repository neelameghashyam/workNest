import { INLINE_IMAGE_TYPES, isEmptyDoc, type Attachment } from '@worknest/shared';
import type { Editor, Range } from '@tiptap/core';
import { Mention } from '@tiptap/extension-mention';
import { PluginKey } from '@tiptap/pm/state';
import { Extension } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { Suggestion, type SuggestionOptions, type SuggestionProps } from '@tiptap/suggestion';
import { LoaderCircle } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { MemberAvatar } from '@/components/common/member';
import { useActiveMembers } from '@/features/team/api';
import { api, errorMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { baseExtensions, toDoc } from './extensions';
import type { RichTextEditorProps } from './rich-text-editor';
import { RichTextToolbar } from './rich-text-toolbar';
import { SlashCommandMenu, type SuggestItem, type SuggestMenuHandle } from './slash-command-menu';
import { matchItems, slashCommands } from './slash-commands';

interface OpenMenu {
  label: string;
  items: SuggestItem[];
  pick: (item: SuggestItem) => void;
  rect: DOMRect | null;
}
const MENU_HEIGHT = 288;

export default function EditorCore({
  value,
  onChange,
  label,
  placeholder = 'Type / for headings, lists, tables and more',
  owner,
  onUpload,
  onSubmit,
  compact,
  autoFocus,
  className,
}: RichTextEditorProps) {
  const members = useActiveMembers();
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [uploads, setUploads] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const menuHandle = useRef<SuggestMenuHandle>(null);
  const editorRef = useRef<Editor | null>(null);

  const uploadImages = async (files: File[], at?: number) => {
    for (const file of files) {
      if (!INLINE_IMAGE_TYPES.includes(file.type)) {
        toast.error(`${file.name} is not an image that can be shown here. Add it as an attachment instead.`);
        continue;
      }
      setUploads((n) => n + 1);
      try {
        const form = new FormData();
        if (owner?.issueId) form.set('issueId', owner.issueId);
        else if (owner?.projectId) form.set('projectId', owner.projectId);
        form.set('file', file, file.name || 'image.png');
        const attachment = await api.post<Attachment>('/attachments', form);
        onUpload?.(attachment);
        const image = {
          type: 'image',
          attrs: {
            attachmentId: attachment.id,
            src: `/api/v1/attachments/${attachment.id}/content`,
            alt: attachment.fileName.replace(/\.\w+$/, ''),
          },
        };
        const editor = editorRef.current;
        if (editor && !editor.isDestroyed)
          editor
            .chain()
            .insertContentAt(Math.min(at ?? editor.state.selection.to, editor.state.doc.content.size), [
              image,
              // Without it the image stays selected and the next key press would replace it.
              { type: 'paragraph' },
            ])
            .run();
      } catch (error) {
        toast.error(`${file.name}: ${errorMessage(error)}`);
      } finally {
        setUploads((n) => n - 1);
      }
    }
  };

  // The editor is created once. Everything it calls later is read from here, so it is never out of date.
  const live = { onChange, onSubmit, members, uploadImages };
  const latest = useRef(live);
  useEffect(() => {
    latest.current = live;
  });

  const extensions = useMemo(() => {
    const suggestion = (
      name: string,
      options: Pick<SuggestionOptions<SuggestItem>, 'char' | 'items' | 'allow'>,
      menuLabel: string,
    ): Omit<SuggestionOptions<SuggestItem>, 'editor'> => {
      const show = (props: SuggestionProps<SuggestItem>) =>
        setMenu({
          label: menuLabel,
          items: props.items,
          pick: (item) => props.command(item),
          rect: props.clientRect?.() ?? null,
        });
      return {
        ...options,
        pluginKey: new PluginKey(name),
        command: ({ editor, range, props }: { editor: Editor; range: Range; props: SuggestItem }) =>
          props.run(editor, range),
        render: () => ({
          onStart: show,
          onUpdate: show,
          onKeyDown: ({ event }) => menuHandle.current?.onKeyDown(event) ?? false,
          onExit: () => setMenu(null),
        }),
      };
    };
    const commands = slashCommands(() => fileInput.current?.click());
    return [
      ...baseExtensions(placeholder),
      Mention.configure({
        HTMLAttributes: { class: 'mention' },
        suggestion: suggestion(
          'mentions',
          {
            char: '@',
            items: ({ query }) =>
              matchItems(
                latest.current.members.map((member) => ({
                  id: member.id,
                  label: member.name,
                  keywords: member.email,
                  icon: <MemberAvatar id={member.id} tip={false} />,
                  run: (editor, range) =>
                    editor
                      .chain()
                      .focus()
                      .insertContentAt(range, [
                        { type: 'mention', attrs: { id: member.id, label: member.name } },
                        { type: 'text', text: ' ' },
                      ])
                      .run(),
                })),
                query,
              ),
          },
          'Mention someone',
        ),
      }),
      Extension.create({
        name: 'slashCommands',
        addProseMirrorPlugins() {
          return [
            Suggestion({
              editor: this.editor,
              ...suggestion(
                'slash',
                {
                  char: '/',
                  items: ({ query }) => matchItems(commands, query),
                  allow: ({ state, range }) => !state.doc.resolve(range.from).parent.type.spec.code,
                },
                'Insert',
              ),
            }),
          ];
        },
      }),
    ];
  }, [placeholder]);

  const editor = useEditor({
    extensions,
    content: value ?? '',
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: {
        'aria-label': label,
        'aria-multiline': 'true',
        role: 'textbox',
        class: cn('rich-text px-3 py-2.5 outline-none', compact ? 'min-h-18' : 'min-h-32'),
      },
      handleKeyDown: (_view, event) => {
        const mod = event.ctrlKey || event.metaKey;
        if (mod && event.key === 'Enter' && latest.current.onSubmit) {
          latest.current.onSubmit();
          return true;
        }
        if (mod && event.key.toLowerCase() === 'k' && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          setLinkOpen(true);
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = [...(event.clipboardData?.files ?? [])];
        // Office apps add a picture of the copied text. The text itself is what should be pasted.
        if (!files.length || event.clipboardData?.getData('text/plain')) return false;
        void latest.current.uploadImages(files);
        return true;
      },
      handleDrop: (view, event, _slice, moved) => {
        const files = [...(event.dataTransfer?.files ?? [])];
        if (moved || !files.length) return false;
        event.preventDefault();
        void latest.current.uploadImages(
          files,
          view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos,
        );
        return true;
      },
    },
    onUpdate: ({ editor: e }) => {
      const doc = toDoc(e.getJSON());
      latest.current.onChange(isEmptyDoc(doc) ? null : doc);
    },
  });
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const menuPosition = useCallback((rect: DOMRect | null): React.CSSProperties => {
    const box = frame.current?.getBoundingClientRect();
    if (!rect || !box) return { top: 0, left: 0 };
    const left = Math.max(0, Math.min(rect.left - box.left, box.width - 240));
    const below = window.innerHeight - rect.bottom;
    return below < MENU_HEIGHT && rect.top > below
      ? { bottom: box.bottom - rect.top + 4, left }
      : { top: rect.bottom - box.top + 4, left };
  }, []);

  return (
    <div
      ref={frame}
      data-editor
      data-menu-open={menu?.items.length ? true : undefined}
      className={cn(
        'relative rounded-md border border-line-strong bg-surface focus-within:border-accent',
        className,
      )}
    >
      <RichTextToolbar
        editor={editor}
        {...(compact ? { compact } : {})}
        linkOpen={linkOpen}
        onLinkOpenChange={setLinkOpen}
        onPickImage={() => fileInput.current?.click()}
      />
      <EditorContent editor={editor} />
      {uploads > 0 && (
        <p role="status" className="flex items-center gap-2 px-3 pb-2 text-xs text-ink-3">
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> Uploading image…
        </p>
      )}
      <input
        ref={fileInput}
        type="file"
        hidden
        multiple
        accept={INLINE_IMAGE_TYPES.join(',')}
        onChange={(e) => {
          void uploadImages([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      {menu && (
        <SlashCommandMenu
          ref={menuHandle}
          label={menu.label}
          items={menu.items}
          onPick={menu.pick}
          style={menuPosition(menu.rect)}
        />
      )}
    </div>
  );
}
