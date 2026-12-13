import { TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import { useStorageStatus } from './api';

/** Tells the owner on every page when changes cannot be stored, because nobody else can fix it. */
export function StorageAlert() {
  const { data } = useStorageStatus(60_000);
  if (!data || (data.state === 'READY' && data.connected)) return null;
  return (
    <div
      role="alert"
      className="flex items-center gap-2.5 border-b border-line bg-warn-soft px-4 py-2 text-sm text-warn"
    >
      <TriangleAlert className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {data.state === 'DEGRADED'
          ? 'Storage needs attention, so changes cannot be saved right now.'
          : 'The storage account cannot be reached.'}
      </span>
      <Link to="/storage" className="shrink-0 font-medium underline">
        Open storage
      </Link>
    </div>
  );
}
