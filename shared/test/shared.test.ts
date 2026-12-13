import { describe, expect, it } from 'vitest';
import {
  can,
  canBeParent,
  canTransition,
  createProjectSchema,
  dateSchema,
  extractMentions,
  extractText,
  formatDuration,
  formatIssueKey,
  isEmptyDoc,
  isSafeHref,
  parseDuration,
  sanitizeRichText,
  startOfWeek,
  textDoc,
  todayIn,
} from '../src';

describe('rich text sanitizing', () => {
  it('keeps supported formatting intact', () => {
    const doc = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Plan' }] },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: true },
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'Ship', marks: [{ type: 'bold' }] }] },
              ],
            },
          ],
        },
        { type: 'codeBlock', attrs: { language: 'ts' }, content: [{ type: 'text', text: 'let a = 1' }] },
      ],
    };
    expect(sanitizeRichText(doc)).toEqual(doc);
  });

  it('drops unknown nodes, unknown marks and extra attributes', () => {
    const clean = sanitizeRichText({
      type: 'doc',
      content: [
        { type: 'script', content: [{ type: 'text', text: 'alert(1)' }] },
        { type: '__proto__' },
        { type: 'constructor' },
        {
          type: 'paragraph',
          attrs: { onclick: 'x()' },
          content: [
            {
              type: 'text',
              text: 'ok',
              marks: [{ type: 'evil' }, { type: 'italic', attrs: { style: 'x' } }],
            },
          ],
        },
      ],
    });
    expect(clean.content).toEqual([
      { type: 'paragraph', content: [{ type: 'text', text: 'ok', marks: [{ type: 'italic' }] }] },
    ]);
  });

  it.each([
    'javascript:alert(1)',
    ' JaVa\tScript:alert(1)',
    'data:text/html,x',
    '//evil.test',
    '/\\evil.test',
    'vbscript:x',
  ])('rejects the link %j', (href) => expect(isSafeHref(href)).toBe(false));
  it.each(['https://a.test', 'mailto:a@b.test', '/issues/WORK-001', '#x'])('accepts the link %j', (href) =>
    expect(isSafeHref(href)).toBe(true),
  );

  it('only allows images that point at stored attachments', () => {
    const clean = sanitizeRichText({
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'data:image/png;base64,AAAA' } },
        { type: 'image', attrs: { src: 'https://tracker.test/x.png', attachmentId: 'att_1' } },
      ],
    });
    expect(clean.content).toHaveLength(1);
    expect(clean.content[0]!.attrs!.src).toBe('/api/v1/attachments/att_1/content');
  });

  it('rejects oversized and deeply nested documents', () => {
    expect(() => sanitizeRichText(textDoc('x'.repeat(100_001)))).toThrow(/too long/);
    let node: Record<string, unknown> = { type: 'paragraph' };
    for (let i = 0; i < 60; i++) node = { type: 'blockquote', content: [node] };
    expect(() => sanitizeRichText({ type: 'doc', content: [node] })).toThrow(/deeply/);
    expect(() => sanitizeRichText('<p>hi</p>')).toThrow();
  });

  it('extracts text and mentions', () => {
    const doc = sanitizeRichText({
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ask ' },
            { type: 'mention', attrs: { id: 'm1', label: 'Ana' } },
          ],
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'today' }] },
      ],
    });
    expect(extractText(doc)).toBe('Ask @Ana today');
    expect(extractMentions(doc)).toEqual(['m1']);
    expect(isEmptyDoc(textDoc(''))).toBe(true);
    expect(isEmptyDoc(doc)).toBe(false);
  });
});

describe('issue rules', () => {
  it('formats keys with at least three digits', () => {
    expect(formatIssueKey('WORK', 1)).toBe('WORK-001');
    expect(formatIssueKey('WORK', 1234)).toBe('WORK-1234');
  });
  it('limits the hierarchy to epic > issue > subtask', () => {
    expect(canBeParent('EPIC', 'STORY')).toBe(true);
    expect(canBeParent('STORY', 'SUBTASK')).toBe(true);
    expect(canBeParent('EPIC', 'SUBTASK')).toBe(false);
    expect(canBeParent('STORY', 'TASK')).toBe(false);
    expect(canBeParent('EPIC', 'EPIC')).toBe(false);
  });
  it('applies configured transitions', () => {
    const transitions = {
      BACKLOG: ['TO_DO' as const],
      TO_DO: [],
      IN_PROGRESS: [],
      IN_REVIEW: [],
      TESTING: [],
      DONE: [],
    };
    expect(canTransition({ transitions }, 'BACKLOG', 'TO_DO')).toBe(true);
    expect(canTransition({ transitions }, 'BACKLOG', 'DONE')).toBe(false);
    expect(canTransition({ transitions: null }, 'BACKLOG', 'DONE')).toBe(true);
  });
});

describe('permissions', () => {
  it('reserves administration for the owner', () => {
    for (const p of [
      'team.manage',
      'config.manage',
      'backups.manage',
      'storage.manage',
      'workspace.manage',
    ] as const) {
      expect(can({ role: 'OWNER' }, p)).toBe(true);
      expect(can({ role: 'MEMBER' }, p)).toBe(false);
    }
    expect(can({ role: 'MEMBER' }, 'issues.write')).toBe(true);
  });
});

describe('dates and durations', () => {
  it('uses the workspace time zone', () => {
    const now = new Date('2026-01-01T20:00:00Z');
    expect(todayIn('UTC', now)).toBe('2026-01-01');
    expect(todayIn('Asia/Kolkata', now)).toBe('2026-01-02');
  });
  it('finds the start of the week', () => {
    expect(startOfWeek('2026-12-13', 1)).toBe('2026-12-07');
    expect(startOfWeek('2026-12-13', 0)).toBe('2026-12-13');
  });
  it('rejects impossible dates', () => {
    expect(dateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(dateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(dateSchema.safeParse('2028-02-29').success).toBe(true);
  });
  it('parses and formats durations', () => {
    expect(parseDuration('1h 30m')).toBe(90);
    expect(parseDuration('1.5h')).toBe(90);
    expect(parseDuration('2d')).toBe(960);
    expect(parseDuration('45')).toBe(45);
    expect(parseDuration('soon')).toBeNull();
    expect(formatDuration(90)).toBe('1h 30m');
    expect(formatDuration(0)).toBe('0m');
  });
  it('rejects projects that end before they start', () => {
    const base = { key: 'work', name: 'Worknest' };
    expect(createProjectSchema.parse(base).key).toBe('WORK');
    expect(
      createProjectSchema.safeParse({ ...base, startDate: '2026-02-01', endDate: '2026-01-01' }).success,
    ).toBe(false);
  });
});
