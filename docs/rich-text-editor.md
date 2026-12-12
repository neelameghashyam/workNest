# Rich text editor

One editor, built on Tiptap, is used for every long text: project descriptions, issue descriptions, acceptance criteria, sprint goals and comments.

## Features

- Paragraphs and headings 1 to 3
- Bold, italic, underline, strikethrough, inline code and links
- Bulleted and numbered lists, checklists, quotes and dividers
- Code blocks with highlighting, tables with resizable columns
- Images by button, paste or drag and drop
- Mentions with `@`, which notify the person
- `/` opens a menu with all blocks; Markdown shortcuts such as `# `, `- ` and `[ ] ` work too
- Checklists can be ticked in the finished text without opening the editor

`Ctrl/⌘ + Enter` sends a comment, `Ctrl/⌘ + K` adds a link. The toolbar shows the other shortcuts.

## Components

All are exported from `client/src/components/editor`.

| Component          | Use                                                      |
| ------------------ | -------------------------------------------------------- |
| `RichTextEditor`   | Writing. Its code is downloaded only when someone starts |
| `ReadOnlyRichText` | Reading. With `onChange`, checklists can be ticked       |
| `RichTextPreview`  | The first lines as plain text                            |
| `RichTextRenderer` | The part of `ReadOnlyRichText` that creates the elements |

```tsx
<RichTextEditor label="Description" value={doc} onChange={setDoc} owner={{ issueId }} />
```

The editor reads `value` once. Give it a new `key` to load other content. `onChange` receives `null` when nothing meaningful is left.

## Stored format

Documents are stored as Tiptap JSON inside the record they belong to:

```json
{
  "type": "doc",
  "content": [
    { "type": "heading", "attrs": { "level": 2 }, "content": [{ "type": "text", "text": "Steps" }] },
    {
      "type": "paragraph",
      "content": [{ "type": "text", "text": "Open the page", "marks": [{ "type": "bold" }] }]
    }
  ]
}
```

HTML is never stored and never inserted into a page. Reading creates React elements directly from the JSON.

## Safety

`sanitizeRichText` in `shared/src/richtext.ts` runs on the server for every document. It builds a new document from a list of allowed nodes, marks and attributes and drops the rest.

- Links may use `http`, `https`, `mailto` or a path inside Worknest. `javascript:` and similar are removed, also when hidden with control characters.
- Images always point to an uploaded attachment. Pasted data URLs and images from other websites are removed.
- A document may have 100,000 characters, 8,000 elements and 24 levels.

## Adding a block type

1. Add the Tiptap extension in `extensions.ts`
2. Allow the node and its attributes in `shared/src/richtext.ts`, otherwise the server removes it
3. Render it in `rich-text-renderer.tsx`
4. Add it to the toolbar or to `slash-commands.tsx`
5. Cover it in `shared/test/shared.test.ts` and `client/test/rich-text.test.tsx`
