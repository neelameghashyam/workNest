import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import { Notice, Panel } from '@/components/ui/surface';
import { useSession } from '@/features/auth/session';
import { errorMessage } from '@/lib/api';
import { useResetWorkspace } from './api';

/** Deletes everything, after the owner has typed the name of the workspace. */
export function ResetPanel({ place }: { place: string }) {
  const { workspace } = useSession();
  const reset = useResetWorkspace();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  // Stays busy until the browser has left this page.
  const busy = reset.isPending || reset.isSuccess;
  const confirmed = name.trim() === workspace.name;
  const change = (next: boolean) => {
    if (busy) return;
    setOpen(next);
    setName('');
    reset.reset();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (confirmed && !busy) reset.mutate(name);
  };
  return (
    <Panel title="Reset Worknest">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-sm">
        <p className="min-w-0 flex-1 basis-64 text-ink-2">
          Deletes everything Worknest has stored in {place} and starts again like a new installation.
        </p>
        <Dialog open={open} onOpenChange={change}>
          <DialogTrigger asChild>
            <Button variant="danger">Reset…</Button>
          </DialogTrigger>
          <DialogContent title="Delete everything and start over?">
            <form onSubmit={submit} className="flex min-h-0 flex-col">
              <DialogBody className="flex flex-col gap-4 text-sm">
                {reset.error && <Notice tone="danger">{errorMessage(reset.error)}</Notice>}
                <Notice tone="danger">
                  This cannot be undone. The files do not go to the trash, and the backups are deleted too.
                </Notice>
                <ul className="list-disc space-y-1 pl-5 text-ink-2">
                  <li>
                    All projects, issues, sprints, comments, time entries and attached files are deleted.
                  </li>
                  <li>All members and invitations are removed, and everyone is signed out.</li>
                  <li>You create a new, empty workspace afterwards.</li>
                </ul>
                <p className="text-ink-2">
                  To keep a copy, first{' '}
                  <Link to="/backups" className="text-accent-ink underline">
                    download a backup
                  </Link>{' '}
                  with all attached files.
                </p>
                <Field label={`Type “${workspace.name}” to confirm`}>
                  {(props) => (
                    <Input
                      {...props}
                      autoComplete="off"
                      disabled={busy}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  )}
                </Field>
              </DialogBody>
              <DialogFooter>
                <Button onClick={() => change(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger" disabled={!confirmed} loading={busy}>
                  Delete everything
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </Panel>
  );
}
