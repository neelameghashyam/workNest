import { extractText, type SearchResult } from '@worknest/shared';
import type { AppContext } from '../../context';
import { toIssueRef } from '../issues/issues.queries';

interface Entry {
  result: SearchResult;
  /** Lower-case texts with the weight a match in them carries, most important first. */
  fields: [text: string, weight: number][];
  updatedAt: string;
}

/** Searchable text of everything, rebuilt after a change and shared by all searches until the next one. */
function entries({ storage }: AppContext): Entry[] {
  return storage.derive('search-entries', () => {
    const lower = (value: string) => value.toLowerCase();
    const list: Entry[] = [];
    for (const p of storage.all('projects'))
      list.push({
        result: {
          kind: 'PROJECT',
          id: p.id,
          title: p.name,
          subtitle: p.key,
          link: `/projects/${p.key}`,
          issue: null,
        },
        fields: [
          [lower(p.key), 10],
          [lower(p.name), 8],
          [lower(extractText(p.description)), 1],
        ],
        updatedAt: p.updatedAt,
      });
    for (const i of storage.all('issues'))
      list.push({
        result: {
          kind: 'ISSUE',
          id: i.id,
          title: i.title,
          subtitle: i.key,
          link: `/issues/${i.key}`,
          issue: toIssueRef(i),
        },
        fields: [
          [lower(i.key), 10],
          [lower(i.title), 6],
          [lower(i.labels.join(' ')), 4],
          [lower(`${extractText(i.description)} ${extractText(i.acceptanceCriteria)}`), 1],
        ],
        updatedAt: i.updatedAt,
      });
    for (const c of storage.all('comments')) {
      const issue = storage.get('issues', c.issueId);
      if (!issue) continue;
      const text = extractText(c.body);
      list.push({
        result: {
          kind: 'COMMENT',
          id: c.id,
          title: text,
          subtitle: `${storage.get('members', c.authorId)?.name ?? 'Someone'} on ${issue.key}`,
          link: `/issues/${issue.key}`,
          issue: toIssueRef(issue),
        },
        fields: [[lower(text), 1]],
        updatedAt: c.createdAt,
      });
    }
    for (const m of storage.all('members'))
      list.push({
        result: { kind: 'MEMBER', id: m.id, title: m.name, subtitle: m.email, link: '/team', issue: null },
        fields: [
          [lower(m.name), 8],
          [lower(m.email), 4],
        ],
        updatedAt: m.joinedAt,
      });
    return list;
  });
}

/** Shortens long text to the part around the first match. */
function excerpt(text: string, word: string): string {
  if (text.length <= 120) return text;
  const start = Math.max(0, text.toLowerCase().indexOf(word) - 40);
  return `${start ? '…' : ''}${text.slice(start, start + 120).trim()}…`;
}

export function search(ctx: AppContext, query: string, limit = 25): SearchResult[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const scored: { entry: Entry; score: number }[] = [];
  for (const entry of entries(ctx)) {
    let score = 0;
    for (const word of words) {
      let best = 0;
      for (const [text, weight] of entry.fields) {
        const at = text.indexOf(word);
        if (at < 0) continue;
        const wordStart = at === 0 || /[^\p{L}\p{N}]/u.test(text[at - 1]!);
        best = Math.max(best, weight * (text === word ? 3 : wordStart ? 2 : 1));
      }
      if (!best) {
        score = 0;
        break;
      }
      score += best;
    }
    if (score) scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.entry.updatedAt.localeCompare(a.entry.updatedAt))
    .slice(0, limit)
    .map(({ entry: { result } }) =>
      result.kind === 'COMMENT' ? { ...result, title: excerpt(result.title, words[0]!) } : result,
    );
}
