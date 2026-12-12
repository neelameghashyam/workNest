import { formatDuration, parseDuration, type WorklogView } from '@worknest/shared';
import { useState, type FormEvent } from 'react';
import { useToday } from '@/components/common/due-date';
import { TypeIcon } from '@/components/common/glyphs';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import { Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Notice } from '@/components/ui/surface';
import { useIssues } from '@/features/issues/api';
import { errorMessage } from '@/lib/api';
import { isDeferred } from '@/lib/query';
import { useSaveWorklog } from './api';

/** Logs time, or changes an entry. Without an issue the person picks one. */
export function WorklogDialog({
  issue,
  entry,
  date,
  onClose,
}: {
  issue?: { id: string; key: string };
  entry?: WorklogView;
  date?: string;
  onClose: () => void;
}) {
  const today = useToday();
  const save = useSaveWorklog();
  const { data: issues = [] } = useIssues({ sort: 'updatedAt', order: 'desc' }, !issue && !entry);
  const [issueId, setIssueId] = useState<string | null>(issue?.id ?? entry?.issueId ?? null);
  const [time, setTime] = useState(entry ? formatDuration(entry.minutes) : '');
  const [day, setDay] = useState(entry?.date ?? date ?? today);
  const [note, setNote] = useState(entry?.note ?? '');
  const [tried, setTried] = useState(false);
  const minutes = parseDuration(time);
  const timeError =
    minutes === null || minutes < 1
      ? 'Write something like 45m or 1h 30m'
      : minutes > 1440
        ? 'One entry cannot be longer than 24 hours'
        : undefined;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (timeError || !issueId || minutes === null) return;
    save.mutate(
      { ...(entry ? { id: entry.id } : {}), issueId, minutes, date: day, note },
      { onSuccess: onClose, onError: (error) => isDeferred(error) && onClose() },
    );
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={entry ? `Edit time on ${entry.issueKey}` : issue ? `Log time on ${issue.key}` : 'Log time'}
      >
        <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogBody className="grid grid-cols-2 gap-4">
            {save.error && !isDeferred(save.error) && (
              <Notice tone="danger" className="col-span-2">
                {errorMessage(save.error)}
              </Notice>
            )}
            {!issue && !entry && (
              <Field
                label="Issue"
                className="col-span-2"
                error={tried && !issueId ? 'Choose an issue' : undefined}
              >
                {(props) => (
                  <Select
                    {...props}
                    searchable
                    value={issueId}
                    onChange={setIssueId}
                    placeholder="Choose an issue"
                    options={issues.map((i) => ({
                      value: i.id,
                      label: `${i.key} ${i.title}`,
                      icon: <TypeIcon type={i.type} />,
                    }))}
                  />
                )}
              </Field>
            )}
            <Field label="Time spent" error={tried ? timeError : undefined}>
              {(props) => (
                <Input
                  {...props}
                  autoFocus
                  placeholder="1h 30m"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
              )}
            </Field>
            <Field label="Date">
              {(props) => <DatePicker {...props} required value={day} onChange={(d) => setDay(d ?? today)} />}
            </Field>
            <Field label="Note" optional className="col-span-2">
              {(props) => (
                <Input {...props} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" loading={save.isPending}>
              {entry ? 'Save' : 'Log time'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
