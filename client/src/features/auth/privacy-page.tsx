import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { Logo } from '@/components/common/logo';

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="mt-6">
    <h2 className="text-base">{title}</h2>
    <div className="mt-1.5 flex flex-col gap-2 text-sm text-ink-2">{children}</div>
  </section>
);

/** Public, also without an account. Google links to it from the sign-in screen. */
export function PrivacyPage() {
  useEffect(() => {
    document.title = 'Privacy · Worknest';
  }, []);
  return (
    <main className="min-h-dvh bg-canvas px-4 py-12">
      <div className="mx-auto max-w-2xl">
        <Link to="/" className="mb-6 flex w-fit items-center gap-2.5">
          <Logo />
          <span className="text-lg font-semibold">Worknest</span>
        </Link>
        <div className="rounded-md border border-line bg-surface p-6">
          <h1 className="text-xl">Privacy policy</h1>
          <p className="mt-1 text-sm text-ink-2">
            Worknest is a private project management tool for one invited team. Last changed on 15 December
            2026.
          </p>
          <Section title="What is stored about you">
            <p>
              When you sign in with Google, Worknest receives your name, email address, profile picture and
              Google account number. It uses them only to recognize you, to show your teammates who you are
              and, if email is turned on, to send you notifications.
            </p>
            <p>
              Worknest also stores what you enter: issues, comments, files, logged time and a history of
              changes. For each sign-in it keeps the time and the name of your browser until the session ends
              or expires. Your Google password is never seen.
            </p>
          </Section>
          <Section title="Where it is stored">
            <p>
              Everything is kept in the Google Drive of the workspace owner, in files that Worknest created
              itself. Worknest cannot see any other files there, and it never asks team members for access to
              their Drive. The server runs at a hosting provider, which handles network data such as your IP
              address to deliver the pages.
            </p>
          </Section>
          <Section title="Who can see it">
            <p>
              Only people the owner has invited. Nothing is sold, shown to advertisers or used to train
              artificial intelligence.
            </p>
            <p>
              Worknest&apos;s use and transfer of information received from Google APIs adheres to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                className="text-accent-ink underline"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements.
            </p>
          </Section>
          <Section title="Cookies">
            <p>
              Worknest only uses the cookies it needs to sign you in. Settings such as the color theme stay in
              your browser. There is no tracking.
            </p>
          </Section>
          <Section title="How long it is kept, and your choices">
            <p>
              Your data is kept for as long as the workspace exists. Deleted issues are removed from the trash
              after 30 days, and backups can hold them for longer. When the owner ends your access, your name
              stays on the work you did.
            </p>
            <p>
              To see, correct or delete your data, write to the workspace owner, whose address Google shows on
              the sign-in screen. You can also remove Worknest at any time in the security settings of your
              Google account.
            </p>
          </Section>
        </div>
      </div>
    </main>
  );
}
