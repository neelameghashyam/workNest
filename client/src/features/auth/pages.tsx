import { zodResolver } from '@hookform/resolvers/zod';
import { bootstrapSchema, type InvitationPreview } from '@worknest/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { Logo } from '@/components/common/logo';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Notice, SkeletonRows } from '@/components/ui/surface';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { ownZone, timeZones } from '@/lib/time-zones';
import { enterWorkspace, useAuthStatus } from './session';
import { SETUP_CODE_KEY } from './setup-code';
import { SignInOptions } from './sign-in';

function Entrance({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Worknest`;
  }, [title]);
  return (
    <main className="flex min-h-dvh items-start justify-center bg-canvas px-4 pt-[12vh] pb-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-2.5">
          <Logo />
          <span className="text-lg font-semibold">Worknest</span>
        </div>
        <div className="rounded-md border border-line bg-surface p-6">
          <h1 className="text-xl">{title}</h1>
          {intro && <p className="mt-1 text-sm text-ink-2">{intro}</p>}
          <div className="mt-5">{children}</div>
        </div>
        <p className="mt-4 text-center text-xs">
          <Link to="/privacy" className="text-ink-2 hover:underline">
            Privacy policy
          </Link>
        </p>
      </div>
    </main>
  );
}

const LOGIN_ERRORS: Record<string, string> = {
  CANCELLED: 'Sign-in was cancelled.',
  NOT_A_MEMBER: 'That Google account is not on this team. Ask the owner for an invitation.',
  DEACTIVATED: 'Your access to this workspace was removed.',
  SIGN_IN_FAILED: 'Google sign-in could not be verified. Try again.',
  STORAGE_UNAVAILABLE: 'Worknest cannot reach its storage right now. Try again in a minute.',
  WRITES_PAUSED: 'Worknest is recovering from an interruption. Try again in a minute.',
};

/** Only paths on this site are followed after signing in. */
const localPath = (value: string | null) => (value && /^\/(?![/\\])/.test(value) ? value : '/');

export function LoginPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const status = useAuthStatus();
  const returnTo = localPath(params.get('returnTo'));
  const error = params.get('error');
  if (status.data && !status.data.initialized) return <Navigate to="/setup" replace />;
  if (status.data?.authenticated) return <Navigate to={returnTo} replace />;
  return (
    <Entrance title="Sign in" intro="Worknest is private. You need an invitation to join.">
      {status.error && <Notice tone="danger">{errorMessage(status.error)}</Notice>}
      {error && (
        <Notice tone="danger" className="mb-4">
          {LOGIN_ERRORS[error] ?? LOGIN_ERRORS.SIGN_IN_FAILED}
        </Notice>
      )}
      <SignInOptions
        returnTo={returnTo}
        onSignedIn={() =>
          void enterWorkspace().then(async () => {
            const { authenticated } = await api.get<{ authenticated: boolean }>('/auth/status');
            if (authenticated) void navigate(returnTo, { replace: true });
            else setParams({ error: 'NOT_A_MEMBER' });
          })
        }
      />
    </Entrance>
  );
}

const RESET_NOTES: Record<string, ReactNode> = {
  done: <Notice tone="ok">Everything was deleted. Worknest is ready to start again.</Notice>,
  unfinished: (
    <Notice tone="warn">
      The storage stopped answering before everything was deleted. Worknest deletes the rest by itself, and
      you can create a workspace as soon as that is done.
    </Notice>
  ),
};

export function SetupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [knownCode] = useState(() => sessionStorage.getItem(SETUP_CODE_KEY) ?? '');
  const note = RESET_NOTES[params.get('reset') ?? ''];
  const status = useAuthStatus();
  const form = useForm({
    resolver: zodResolver(bootstrapSchema),
    defaultValues: { token: knownCode, workspaceName: '', timezone: ownZone },
  });
  const create = useMutation({
    mutationFn: (values: { token: string; workspaceName: string; timezone: string }) =>
      api.post('/auth/bootstrap', values),
    meta: { silent: true },
    onSuccess: async () => {
      sessionStorage.removeItem(SETUP_CODE_KEY);
      await enterWorkspace();
      void navigate('/', { replace: true });
    },
  });
  if (!status.data)
    return (
      <Entrance title="Set up Worknest">
        {status.error ? (
          <Notice tone="danger">{errorMessage(status.error)}</Notice>
        ) : (
          <SkeletonRows rows={3} />
        )}
      </Entrance>
    );
  if (status.data.initialized && !create.isSuccess) return <Navigate to="/" replace />;
  const identity = status.data.pendingIdentity;
  if (!identity)
    return (
      <Entrance
        title="Set up Worknest"
        intro="The account you sign in with becomes the owner of this workspace."
      >
        {note && <div className="mb-4">{note}</div>}
        <SignInOptions returnTo="/setup" onSignedIn={() => void status.refetch()} />
      </Entrance>
    );
  const { errors } = form.formState;
  return (
    <Entrance title="Create your workspace" intro={`Signed in as ${identity.email}`}>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={(e) => void form.handleSubmit((values) => create.mutate(values))(e)}
      >
        {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : note}
        <Field label="Workspace name" error={errors.workspaceName?.message}>
          {(props) => <Input autoFocus maxLength={60} {...props} {...form.register('workspaceName')} />}
        </Field>
        <Field
          label="Setup code"
          hint={
            knownCode
              ? 'Already filled in for you.'
              : 'Printed in the server log when Worknest starts for the first time.'
          }
          error={errors.token?.message}
        >
          {(props) => (
            <Input autoComplete="off" className="font-mono" {...props} {...form.register('token')} />
          )}
        </Field>
        <Field label="Time zone" error={errors.timezone?.message}>
          {(props) => (
            <Select
              {...props}
              options={timeZones}
              value={form.watch('timezone')}
              onChange={(zone) => form.setValue('timezone', zone, { shouldValidate: true })}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" loading={create.isPending}>
          Create workspace
        </Button>
      </form>
    </Entrance>
  );
}

const TOKEN_KEY = 'worknest.invite';

/** The token arrives after "#". It is moved out of the address bar at once and survives the Google redirect. */
function useInvitationToken() {
  const [token] = useState(() => {
    const fromLink = window.location.hash.slice(1);
    if (fromLink) sessionStorage.setItem(TOKEN_KEY, fromLink);
    return fromLink || sessionStorage.getItem(TOKEN_KEY);
  });
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);
  return token;
}

export function InvitePage() {
  const navigate = useNavigate();
  const token = useInvitationToken();
  const status = useAuthStatus();
  const preview = useQuery({
    queryKey: ['invitation', token],
    enabled: Boolean(token),
    retry: false,
    queryFn: () => api.post<InvitationPreview>('/team/invitations/preview', { token }),
  });
  const accept = useMutation({
    mutationFn: () => api.post('/team/invitations/accept', { token }),
    meta: { silent: true },
    onSuccess: async () => {
      sessionStorage.removeItem(TOKEN_KEY);
      await enterWorkspace();
      void navigate('/', { replace: true });
    },
  });
  if (status.data?.authenticated && !accept.isSuccess) return <Navigate to="/" replace />;
  if (!token || preview.error)
    return (
      <Entrance title="Invitation">
        <Notice tone="danger">
          {preview.error
            ? errorMessage(preview.error)
            : 'This link is incomplete. Open the full link you were sent.'}
        </Notice>
      </Entrance>
    );
  if (!preview.data || !status.data)
    return (
      <Entrance title="Invitation">
        <SkeletonRows rows={2} />
      </Entrance>
    );
  const { workspaceName, invitedByName, email, expiresAt } = preview.data;
  const identity = status.data.pendingIdentity;
  const matches = identity?.email === email;
  return (
    <Entrance
      title={`Join ${workspaceName}`}
      intro={`${invitedByName} invited ${email}. The invitation is valid until ${formatDateTime(expiresAt)}.`}
    >
      {accept.error && (
        <Notice tone="danger" className="mb-4">
          {errorMessage(accept.error)}
        </Notice>
      )}
      {identity && matches ? (
        <Button
          variant="primary"
          className="h-10 w-full"
          loading={accept.isPending}
          onClick={() => accept.mutate()}
        >
          Join as {identity.name}
        </Button>
      ) : (
        <>
          {identity && (
            <Notice tone="warn" className="mb-4">
              You signed in as {identity.email}. Use {email} to accept this invitation.
            </Notice>
          )}
          <SignInOptions returnTo="/invite" email={email} onSignedIn={() => void status.refetch()} />
        </>
      )}
    </Entrance>
  );
}
