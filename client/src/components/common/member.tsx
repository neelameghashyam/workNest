import { UserRound } from 'lucide-react';
import { Avatar } from 'radix-ui';
import { Tip } from '@/components/ui/menu';
import { useMembers } from '@/features/team/api';
import { cn } from '@/lib/utils';

/** Assigned in joining order, so the first four people never share a colour. */
const TINTS = ['bg-[#0f6a72]', 'bg-[#9a4f25]', 'bg-[#5d5596]', 'bg-[#4f6f2c]', 'bg-[#8a3f63]'];
const SIZES = { sm: 'size-5 text-[9px]', md: 'size-7 text-[11px]', lg: 'size-9 text-sm' };

const initials = (name: string) => {
  const words = name.trim().split(/\s+/);
  return ((words[0]?.[0] ?? '?') + (words.length > 1 ? words.at(-1)![0]! : '')).toUpperCase();
};

export function MemberAvatar({
  id,
  size = 'sm',
  tip = true,
  className,
}: {
  id: string | null;
  size?: keyof typeof SIZES;
  tip?: boolean;
  className?: string;
}) {
  const { data: members = [] } = useMembers();
  const index = members.findIndex((m) => m.id === id);
  const member = members[index];
  const name = member?.name ?? (id ? 'Former member' : 'Unassigned');
  const base = cn(
    'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium text-white select-none',
    SIZES[size],
    className,
  );
  if (!member)
    return (
      <Tip content={tip ? name : null}>
        <span
          role="img"
          aria-label={name}
          className={cn(base, 'border border-dashed border-line-strong text-ink-3')}
        >
          <UserRound className="size-3/5" aria-hidden />
        </span>
      </Tip>
    );
  return (
    <Tip content={tip ? name : null}>
      <Avatar.Root
        role="img"
        aria-label={name}
        className={cn(
          base,
          TINTS[index % TINTS.length],
          member.status === 'DEACTIVATED' && 'opacity-50 grayscale',
        )}
      >
        {member.avatarUrl && (
          <Avatar.Image src={member.avatarUrl} alt="" referrerPolicy="no-referrer" className="size-full" />
        )}
        <Avatar.Fallback aria-hidden>{initials(name)}</Avatar.Fallback>
      </Avatar.Root>
    </Tip>
  );
}

export function MemberName({ id }: { id: string | null }) {
  const { data: members } = useMembers();
  if (!id) return <>Unassigned</>;
  return <>{members ? (members.find((m) => m.id === id)?.name ?? 'Former member') : ''}</>;
}
