import type { RichTextDoc } from '@worknest/shared';
import { generateJSON } from '@tiptap/core';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ReadOnlyRichText, RichTextPreview } from '@/components/editor';
import { baseExtensions } from '@/components/editor/extensions';
import { matchItems, slashCommands } from '@/components/editor/slash-commands';
import { renderApp } from './render';

const doc = (...content: RichTextDoc['content']): RichTextDoc => ({ type: 'doc', content });
const text = (value: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({
  type: 'text',
  text: value,
  ...(marks ? { marks } : {}),
});

describe('reading rich text', () => {
  it('renders structure, links and the current name of a mentioned person', () => {
    renderApp(
      <ReadOnlyRichText
        doc={doc(
          { type: 'heading', attrs: { level: 1 }, content: [text('Scope')] },
          {
            type: 'paragraph',
            content: [
              text('docs', [{ type: 'link', attrs: { href: 'https://example.com/' } }]),
              { type: 'mention', attrs: { id: 'mem_1', label: 'Old name' } },
            ],
          },
        )}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Scope', level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'docs' })).toHaveAttribute('href', 'https://example.com/');
    expect(screen.getByText('@Asha Verma')).toBeInTheDocument();
  });

  it('shows the text of an unsafe link without the link', () => {
    renderApp(
      <ReadOnlyRichText
        doc={doc({
          type: 'paragraph',
          content: [text('click', [{ type: 'link', attrs: { href: 'java\nscript:alert(1)' } }])],
        })}
      />,
    );
    expect(screen.getByText('click')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('ticks one checklist item without changing the original', async () => {
    const item = (label: string) => ({
      type: 'taskItem',
      attrs: { checked: false },
      content: [{ type: 'paragraph', content: [text(label)] }],
    });
    const original = doc({ type: 'taskList', content: [item('First'), item('Second')] });
    const onChange = vi.fn();
    renderApp(<ReadOnlyRichText doc={original} onChange={onChange} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Second' }));
    const next = onChange.mock.calls[0]![0] as RichTextDoc;
    expect(next.content[0]!.content!.map((n) => n.attrs!.checked)).toEqual([false, true]);
    expect(original.content[0]!.content![1]!.attrs!.checked).toBe(false);
  });

  it('keeps checklists read-only when changes are not allowed', () => {
    renderApp(
      <ReadOnlyRichText
        doc={doc({
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [{ type: 'paragraph', content: [text('Done')] }],
            },
          ],
        })}
      />,
    );
    expect(screen.getByRole('checkbox')).toBeDisabled();
  });

  it('previews plain text and shows a fallback for empty documents', () => {
    renderApp(
      <>
        <RichTextPreview doc={doc({ type: 'paragraph', content: [text('Hello there')] })} />
        <ReadOnlyRichText doc={doc({ type: 'paragraph' })} empty="Nothing yet" />
      </>,
    );
    expect(screen.getByText('Hello there')).toBeInTheDocument();
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
  });
});

describe('writing rich text', () => {
  const parse = (html: string) => JSON.stringify(generateJSON(html, baseExtensions('')));

  it('keeps pasted formatting and drops unsafe links, remote images and embedded images', () => {
    const json = parse(
      '<h2>Title</h2><p><b>bold</b> <a href="javascript:alert(1)">bad</a> <a href="https://example.com">good</a></p><img src="data:image/png;base64,AAAA"><img src="https://example.com/a.png">',
    );
    expect(json).toContain('"level":2');
    expect(json).toContain('"bold"');
    expect(json).toContain('https://example.com"');
    expect(json).not.toContain('javascript');
    expect(json).not.toContain('"image"');
  });

  it('rebuilds the address of a copied attachment image from its id', () => {
    expect(parse('<img src="https://evil.example/x.png" data-attachment-id="att_1">')).toContain(
      '/api/v1/attachments/att_1/content',
    );
  });

  it('finds slash commands by name and by keyword', () => {
    const commands = slashCommands(() => undefined);
    expect(matchItems(commands, 'todo').map((c) => c.id)).toEqual(['checklist']);
    expect(matchItems(commands, 'head').map((c) => c.id)).toEqual(['h1', 'h2', 'h3']);
    expect(matchItems(commands, 'zzz')).toEqual([]);
  });
});
