import { useState } from 'react';
import { StatusGlyph } from '@/components/common/glyphs';
import { Button } from '@/components/ui/button';
import { Panel, Progress } from '@/components/ui/surface';
import { useConfig } from '@/features/auth/session';
import { useEpics } from '@/features/issues/api';
import { IssueLink } from '@/features/issues/issue-link';
import { plural } from '@/lib/format';

const SHORT = 6;

/** How far each epic of a project is. Finished ones come last. */
export function EpicsPanel({ projectId }: { projectId: string }) {
  const { data = [] } = useEpics(projectId);
  const { statusLabels } = useConfig();
  const [all, setAll] = useState(false);
  if (!data.length) return null;
  const epics = [...data.filter((e) => e.status !== 'DONE'), ...data.filter((e) => e.status === 'DONE')];
  return (
    <Panel title="Epics">
      <ul className="py-1">
        {epics.slice(0, all ? undefined : SHORT).map((epic) => {
          const { total, done, points, donePoints } = epic.progress;
          return (
            <li key={epic.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
              <span className="flex min-w-48 flex-1 items-center gap-2.5">
                <StatusGlyph status={epic.status} />
                <span className="sr-only">{statusLabels[epic.status]}</span>
                <IssueLink issueKey={epic.key} className="truncate hover:underline">
                  {epic.title}
                </IssueLink>
              </span>
              {total ? (
                <span className="flex min-w-56 flex-1 items-center gap-3">
                  <Progress value={done} max={total} label={`${epic.title} done`} className="flex-1" />
                  <span className="tnum w-40 text-right text-xs whitespace-nowrap text-ink-3">
                    {done} of {plural(total, 'issue')}
                    {points > 0 && ` · ${donePoints} of ${plural(points, 'point')}`}
                  </span>
                </span>
              ) : (
                <span className="min-w-56 flex-1 text-xs text-ink-3">No issues yet</span>
              )}
            </li>
          );
        })}
      </ul>
      {epics.length > SHORT && !all && (
        <div className="border-t border-line px-2 py-1.5">
          <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
            Show all {epics.length}
          </Button>
        </div>
      )}
    </Panel>
  );
}
