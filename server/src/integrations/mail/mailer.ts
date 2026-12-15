import { createTransport } from 'nodemailer';
import type { MailConfig } from '../../config/env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** `server` means no mail gets out at the moment, `recipient` that this one was refused. */
export class MailError extends Error {
  constructor(
    readonly scope: 'server' | 'recipient',
    message: string,
  ) {
    super(message);
    this.name = 'MailError';
  }
}

// The answer of a mail server can repeat addresses, so only the kind of failure is passed on.
function explain(error: unknown): MailError {
  const { code, responseCode } = error as { code?: string; responseCode?: number };
  const answer = responseCode ? ` (answer ${responseCode})` : '';
  if (code === 'EAUTH' || responseCode === 530 || responseCode === 535)
    return new MailError('server', `The mail server refused the user name or password${answer}`);
  if (code === 'EENVELOPE' || code === 'EMESSAGE')
    return new MailError('recipient', `The mail server did not accept the message${answer}`);
  if (code === 'ETLS') return new MailError('server', 'The mail server offers no encrypted connection');
  return new MailError('server', `The mail server cannot be reached${code ? ` (${code})` : ''}`);
}

export function createMailer(config: MailConfig): Mailer {
  const encrypted = config.port === 465;
  const transport = createTransport({
    host: config.host,
    port: config.port,
    secure: encrypted,
    // The password is never sent over an unencrypted connection.
    requireTLS: !encrypted && config.login !== null,
    ...(config.login ? { auth: { user: config.login.user, pass: config.login.password } } : {}),
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    // Messages are built here from plain strings. Nothing may be read from files or addresses.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  return {
    async send({ to, ...mail }) {
      try {
        await transport.sendMail({
          ...mail,
          from: config.from,
          to: { name: '', address: to },
          headers: { 'Auto-Submitted': 'auto-generated' },
        });
      } catch (error) {
        throw explain(error);
      }
    },
  };
}
