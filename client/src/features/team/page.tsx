import { zodResolver } from '@hookform/resolvers/zod';
import { createInvitationSchema, formatDuration, parseDuration, type Member } from '@worknest/shared';
import { Copy, Ellipsis, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { Page } from '@/app/page';
import { MemberAvatar } from '@/components/common/member';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog, DialogBody, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Field, Input } from '@/components/ui/field';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/menu';
import { Badge, ErrorState, Notice, Panel, Progress, SkeletonRows } from '@/components/ui/surface';
import { Table, Td, Th, Tr } from '@/components/ui/table';
import { useSession } from '@/features/auth/session';
import { ApiError, errorMessage } from '@/lib/api';
import { formatDateTime, plural, timeAgo } from '@/lib/format';
import {
  useInvitations,
  useInvite,
  useMembers,
  useRemoveMember,
  useRevokeInvitation,
  useTeamStats,
  useUpdateMember,
} from './api';

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { config } = useSession();
  const invite = useInvite();
  const form = useForm({ resolver: zodResolver(createInvitationSchema), defaultValues: { email: '' } });
  const close = (next: boolean) => {
    onOpenChange(next);
    if (next) return;
    form.reset();
    invite.reset();
  };
  const link = invite.data?.link;
  const copy = async () => {
    await navigator.clipboard.writeText(link ?? '');
    toast.success('Invitation link copied');
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent
        title={link ? 'Share this link' : 'Invite a member'}
        description={
          link
            ? `Only ${invite.data?.invitation.email} can use it, once. It is shown only now.`
            : `They sign in with this Google account. The link works for ${config.invitationTtlHours} hours.`
        }
      >
        {link ? (
          <>
            <DialogBody>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={link}
                  aria-label="Invitation link"
                  className="font-mono text-xs"
                  onFocus={(e) => e.target.select()}
                />
                <Button variant="primary" onClick={() => void copy()}>
                  <Copy /> Copy
                </Button>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => close(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form noValidate onSubmit={(e) => void form.handleSubmit(({ email }) => invite.mutate(email))(e)}>
            <DialogBody>
              <Field
                label="Google account email"
                error={
                  form.formState.errors.email?.message ??
                  (invite.error instanceof ApiError
                    ? (invite.error.fields.email ?? errorMessage(invite.error))
                    : undefined)
                }
              >
                {(props) => <Input type="email" autoFocus {...props} {...form.register('email')} />}
              </Field>
            </DialogBody>
            <DialogFooter>
              <Button onClick={() => close(false)}>Cancel</Button>
              <Button type="submit" variant="primary" loading={invite.isPending}>
                Create link
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function CapacityDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const update = useUpdateMember();
  const [text, setText] = useState(formatDuration(member.weeklyCapacityMinutes));
  const minutes = parseDuration(text);
  const valid = minutes !== null && minutes <= 10_080;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={`Weekly capacity of ${member.name}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid)
              update.mutate({ id: member.id, weeklyCapacityMinutes: minutes }, { onSuccess: onClose });
          }}
        >
          <DialogBody>
            <Field
              label="Hours per week"
              hint="Used to compare planned work with the time available."
              error={valid ? undefined : 'Write something like 32h or 37h 30m'}
            >
              {(props) => (
                <Input autoFocus {...props} value={text} onChange={(e) => setText(e.target.value)} />
              )}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!valid} loading={update.isPending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MemberActions({ member }: { member: Member }) {
  const [dialog, setDialog] = useState<'capacity' | 'remove' | null>(null);
  const update = useUpdateMember();
  const remove = useRemoveMember();
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${member.name}`}>
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDialog('capacity')}>Set capacity…</DropdownMenuItem>
          {member.role === 'MEMBER' && member.status === 'ACTIVE' && (
            <DropdownMenuItem danger onSelect={() => setDialog('remove')}>
              Remove from team…
            </DropdownMenuItem>
          )}
          {member.status === 'DEACTIVATED' && (
            <DropdownMenuItem onSelect={() => update.mutate({ id: member.id, status: 'ACTIVE' })}>
              Reactivate
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === 'capacity' && <CapacityDialog member={member} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog === 'remove'}
        onOpenChange={() => setDialog(null)}
        title={`Remove ${member.name}?`}
        description="They are signed out everywhere and their open issues become unassigned. Their comments and history stay, and you can reactivate them later."
        action="Remove"
        onConfirm={() => remove.mutateAsync(member.id)}
      />
    </>
  );
}

export function Component() {
  const { isOwner } = useSession();
  const members = useMembers();
  const stats = useTeamStats();
  const invitations = useInvitations(isOwner);
  const revoke = useRevokeInvitation();
  const [inviting, setInviting] = useState(false);
  const byId = new Map(stats.data?.members.map((m) => [m.memberId, m]));
  const full = stats.data?.seatsAvailable === 0;
  const seats = stats.data
    ? `${stats.data.activeUsers} of ${stats.data.maxUsers} seats used` +
      (stats.data.pendingInvitations ? `, ${plural(stats.data.pendingInvitations, 'open invitation')}` : '')
    : undefined;
  return (
    <Page
      title="Team"
      description={seats}
      actions={
        isOwner && (
          <Button variant="primary" disabled={full} onClick={() => setInviting(true)}>
            <UserPlus /> Invite member
          </Button>
        )
      }
    >
      <InviteDialog open={inviting} onOpenChange={setInviting} />
      {isOwner && full && (
        <Notice>All seats are taken. Remove a member or revoke an invitation to invite someone new.</Notice>
      )}
      <Panel>
        {members.error ? (
          <ErrorState error={members.error} onRetry={() => void members.refetch()} />
        ) : !members.data ? (
          <SkeletonRows rows={4} />
        ) : (
          <Table className="min-w-160">
            <thead>
              <tr>
                <Th>Member</Th>
                <Th>Role</Th>
                <Th className="text-right">Open</Th>
                <Th className="text-right">In progress</Th>
                <Th className="text-right">Done, 30 days</Th>
                <Th className="w-56">Planned work</Th>
                <Th className="text-right">Logged this week</Th>
                {isOwner && (
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                )}
              </tr>
            </thead>
            <tbody>
              {members.data.map((member) => {
                const stat = byId.get(member.id);
                return (
                  <Tr key={member.id}>
                    <Td className="py-2">
                      <div className="flex items-center gap-3">
                        <MemberAvatar id={member.id} size="md" tip={false} />
                        <div className="min-w-0">
                          <p className="truncate font-medium">{member.name}</p>
                          <p className="truncate text-xs text-ink-3">{member.email}</p>
                        </div>
                      </div>
                    </Td>
                    <Td>
                      {member.status === 'DEACTIVATED' ? (
                        <Badge>Removed</Badge>
                      ) : member.role === 'OWNER' ? (
                        <Badge tone="accent">Owner</Badge>
                      ) : (
                        'Member'
                      )}
                    </Td>
                    <Td className="tnum text-right">{stat?.openIssues}</Td>
                    <Td className="tnum text-right">{stat?.inProgress}</Td>
                    <Td className="tnum text-right">{stat?.completedLast30Days}</Td>
                    <Td>
                      {stat && (
                        <div className="flex flex-col gap-1">
                          <Progress
                            value={stat.openEstimateMinutes}
                            max={stat.weeklyCapacityMinutes}
                            label={`Planned work of ${member.name}`}
                          />
                          <span className="tnum text-xs text-ink-3">
                            {formatDuration(stat.openEstimateMinutes)} of{' '}
                            {formatDuration(stat.weeklyCapacityMinutes)} a week
                          </span>
                        </div>
                      )}
                    </Td>
                    <Td className="tnum text-right">{stat && formatDuration(stat.loggedThisWeek)}</Td>
                    {isOwner && (
                      <Td className="text-right">
                        <MemberActions member={member} />
                      </Td>
                    )}
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Panel>
      {isOwner && Boolean(invitations.data?.length) && (
        <Panel title="Invitations">
          <Table className="min-w-160">
            <thead>
              <tr>
                <Th>Email</Th>
                <Th>Status</Th>
                <Th>Sent</Th>
                <Th>Expires</Th>
                <Th>
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {invitations.data?.map((invitation) => (
                <Tr key={invitation.id}>
                  <Td>{invitation.email}</Td>
                  <Td>
                    <Badge
                      tone={
                        invitation.status === 'PENDING'
                          ? 'warn'
                          : invitation.status === 'ACCEPTED'
                            ? 'ok'
                            : 'neutral'
                      }
                    >
                      {invitation.status.charAt(0) + invitation.status.slice(1).toLowerCase()}
                    </Badge>
                  </Td>
                  <Td className="text-ink-2">{timeAgo(invitation.createdAt)}</Td>
                  <Td className="text-ink-2">
                    {invitation.status === 'PENDING' && formatDateTime(invitation.expiresAt)}
                  </Td>
                  <Td className="text-right">
                    {invitation.status === 'PENDING' && (
                      <ConfirmDialog
                        trigger={<Button size="sm">Revoke</Button>}
                        title={`Revoke the invitation for ${invitation.email}?`}
                        description="The link stops working immediately."
                        action="Revoke"
                        onConfirm={() => revoke.mutateAsync(invitation.id)}
                      />
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Panel>
      )}
    </Page>
  );
}
