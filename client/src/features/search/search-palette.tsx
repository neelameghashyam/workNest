import type { SearchResult } from '@worknest/shared';
import { useQuery } from '@tanstack/react-query';
import { FolderKanban, MessageSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { NAV } from '@/app/nav';
import { StatusGlyph, TypeIcon } from '@/components/common/glyphs';
import { MemberAvatar } from '@/components/common/member';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { useSession } from '@/features/auth/session';
import { useOpenCreateIssue } from '@/features/issues/create-issue';
import { api, errorMessage } from '@/lib/api';
import { useDebounced } from '@/lib/use-debounced';

const GROUPS: { kind: SearchResult['kind']; label: string }[] = [
  { kind: 'ISSUE', label: 'Issues' },
  { kind: 'PROJECT', label: 'Projects' },
  { kind: 'COMMENT', label: 'Comments' },
  { kind: 'MEMBER', label: 'People' },
];

function ResultIcon({ result }: { result: SearchResult }) {
  if (result.issue && result.kind === 'ISSUE') return <TypeIcon type={result.issue.type} />;
  if (result.kind === 'MEMBER') return <MemberAvatar id={result.id} tip={false} />;
  const Icon = result.kind === 'PROJECT' ? FolderKanban : MessageSquare;
  return <Icon className="size-4 shrink-0 text-ink-3" aria-hidden />;
}

function Palette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const createIssue = useOpenCreateIssue();
  const { isOwner } = useSession();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim(), 150);
  const { data, error, isFetching } = useQuery({
    queryKey: ['search', query],
    enabled: query.length > 0,
    queryFn: () => api.get<SearchResult[]>('/search', { q: query }),
    placeholderData: (previous) => previous,
  });
  const go = (path: string) => {
    onClose();
    void navigate(path);
  };
  const typed = text.trim().toLowerCase();
  const pages = NAV.flatMap((g) => g.items).filter(
    (item) => (isOwner || !item.ownerOnly) && item.label.toLowerCase().includes(typed),
  );
  const results = typed ? (data ?? []) : [];
  const nothing = typed && query === text.trim() && !isFetching && !results.length && !pages.length;
  return (
    <Command shouldFilter={false} label="Search">
      <CommandInput
        autoFocus
        value={text}
        onValueChange={setText}
        placeholder="Search issues, projects, comments and people"
        className="h-12 text-base"
      />
      <CommandList className="max-h-[60vh]">
        {error && <p className="px-3 py-5 text-center text-sm text-danger">{errorMessage(error)}</p>}
        {nothing && !error && (
          <p className="px-3 py-5 text-center text-sm text-ink-3">Nothing found for “{text.trim()}”</p>
        )}
        {GROUPS.map(({ kind, label }) => {
          const matches = results.filter((r) => r.kind === kind);
          if (!matches.length) return null;
          return (
            <CommandGroup key={kind} heading={label}>
              {matches.map((result) => (
                <CommandItem
                  key={`${kind}${result.id}`}
                  value={`${kind}${result.id}`}
                  onSelect={() => go(result.link)}
                >
                  <ResultIcon result={result} />
                  {kind === 'ISSUE' && result.issue && (
                    <span className="font-mono text-xs text-ink-3">{result.issue.key}</span>
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {kind === 'ISSUE' && result.issue ? result.issue.title : result.title}
                  </span>
                  {kind === 'ISSUE' && result.issue ? (
                    <StatusGlyph status={result.issue.status} />
                  ) : (
                    <span className="max-w-48 truncate text-xs text-ink-3">{result.subtitle}</span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
        {!typed && (
          <CommandGroup heading="Create">
            <CommandItem
              value="create-issue"
              onSelect={() => {
                onClose();
                createIssue();
              }}
            >
              <Plus className="size-4 text-ink-3" /> New issue{' '}
              <kbd className="ml-auto font-mono text-2xs text-ink-3">C</kbd>
            </CommandItem>
            <CommandItem value="create-project" onSelect={() => go('/projects?new=1')}>
              <Plus className="size-4 text-ink-3" /> New project
            </CommandItem>
          </CommandGroup>
        )}
        {pages.length > 0 && (
          <CommandGroup heading="Go to">
            {pages.map((item) => (
              <CommandItem key={item.to} value={item.to} onSelect={() => go(item.to)}>
                <item.icon className="size-4 text-ink-3" aria-hidden /> {item.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </Command>
  );
}

export function SearchPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Search" bare className="max-w-xl">
        <Palette onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
