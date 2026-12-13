import { cn } from '@/lib/utils';

export const Logo = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 32 32" className={cn('size-7', className)} aria-hidden>
    <rect width="32" height="32" rx="7" className="fill-[#0f5c63]" />
    <path
      d="M7 11.5 11 22l5-9 5 9 4-10.5"
      fill="none"
      stroke="#fff"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
