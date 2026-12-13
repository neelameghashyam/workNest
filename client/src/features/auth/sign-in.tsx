import { zodResolver } from '@hookform/resolvers/zod';
import { API_PREFIX, devLoginSchema } from '@worknest/shared';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/surface';
import { api } from '@/lib/api';
import { useAuthStatus } from './session';

const GoogleMark = () => (
  <svg viewBox="0 0 18 18" aria-hidden className="size-4">
    <path
      fill="#4285F4"
      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
    />
    <path
      fill="#34A853"
      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.91-2.26c-.81.54-1.84.86-3.05.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18Z"
    />
    <path fill="#FBBC05" d="M3.96 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3-2.33Z" />
    <path
      fill="#EA4335"
      d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58Z"
    />
  </svg>
);

/** Google sign-in, plus a plain form while developing without Google credentials. */
export function SignInOptions({
  returnTo,
  email,
  onSignedIn,
}: {
  returnTo: string;
  email?: string;
  onSignedIn: () => void;
}) {
  const { data: status } = useAuthStatus();
  const form = useForm({
    resolver: zodResolver(devLoginSchema),
    defaultValues: { email: email ?? '', name: '' },
  });
  const devLogin = useMutation({
    mutationFn: (values: { email: string; name: string }) => api.post('/auth/dev', values),
    onSuccess: onSignedIn,
  });
  if (!status) return null;
  return (
    <div className="flex flex-col gap-5">
      {status.googleEnabled && (
        <Button
          className="h-10 w-full"
          onClick={() =>
            window.location.assign(`${API_PREFIX}/auth/google?returnTo=${encodeURIComponent(returnTo)}`)
          }
        >
          <GoogleMark /> Continue with Google
        </Button>
      )}
      {!status.googleEnabled && !status.devLoginEnabled && (
        <Notice tone="warn">Google sign-in has not been set up on this server yet.</Notice>
      )}
      {status.devLoginEnabled && (
        <form
          noValidate
          onSubmit={(e) => void form.handleSubmit((values) => devLogin.mutate(values))(e)}
          className="flex flex-col gap-3"
        >
          <p className="text-sm text-ink-2">
            Development sign-in. Any name and email works, and it is not available in production.
          </p>
          <Field label="Email" error={form.formState.errors.email?.message}>
            {(props) => <Input type="email" autoComplete="email" {...props} {...form.register('email')} />}
          </Field>
          <Field label="Name" error={form.formState.errors.name?.message}>
            {(props) => <Input autoComplete="name" {...props} {...form.register('name')} />}
          </Field>
          <Button type="submit" variant="primary" loading={devLogin.isPending}>
            Continue
          </Button>
        </form>
      )}
    </div>
  );
}
