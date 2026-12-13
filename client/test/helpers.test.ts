import { afterEach, describe, expect, it, vi } from 'vitest';
import { suggestKey } from '@/features/projects/project-dialog';
import { nextSprintName } from '@/features/sprints/sprint-dialogs';
import { toQuery } from '@/lib/api';
import { formatBytes, formatDue, timeAgo } from '@/lib/format';

describe('formatting', () => {
  afterEach(() => vi.useRealTimers());

  it('names nearby due dates', () => {
    expect(formatDue('2026-06-17', '2026-06-17')).toBe('Today');
    expect(formatDue('2026-06-18', '2026-06-17')).toBe('Tomorrow');
    expect(formatDue('2026-06-16', '2026-06-17')).toBe('Yesterday');
  });

  it('tells how long ago something happened', () => {
    vi.useFakeTimers({ now: new Date('2026-06-17T12:00:00Z') });
    expect(timeAgo('2026-06-17T11:59:30Z')).toBe('just now');
    expect(timeAgo('2026-06-17T11:15:00Z')).toBe('45 min ago');
    expect(timeAgo('2026-06-17T09:00:00Z')).toBe('3 h ago');
    expect(timeAgo('2026-06-16T09:00:00Z')).toBe('1 day ago');
    expect(timeAgo('2026-06-01T09:00:00Z')).toBe('1 Jun');
  });

  it('shows sizes with a sensible unit', () => {
    expect([formatBytes(900), formatBytes(1536), formatBytes(15 * 1024 ** 2)]).toEqual([
      '900 B',
      '1.5 KB',
      '15 MB',
    ]);
  });
});

describe('project keys', () => {
  it('suggests a key from the name', () => {
    expect(suggestKey('Customer portal')).toBe('CP');
    expect(suggestKey('Website')).toBe('WEBS');
    expect(suggestKey('2027 plan')).toBe('P');
    expect(suggestKey('')).toBe('');
  });
});

describe('query strings', () => {
  it('joins lists and leaves out empty values', () => {
    expect(
      toQuery({ status: ['TO_DO', 'DONE'], q: '', overdue: false, projectId: undefined, limit: 5 }),
    ).toBe('?status=TO_DO%2CDONE&limit=5');
  });
});

describe('sprint names', () => {
  it('continues the numbering that is in use', () => {
    expect(nextSprintName([])).toBe('Sprint 1');
    expect(nextSprintName([{ name: 'Sprint 7' }, { name: 'Hardening' }])).toBe('Sprint 8');
    expect(nextSprintName([{ name: 'Launch' }])).toBe('Sprint 2');
  });
});
