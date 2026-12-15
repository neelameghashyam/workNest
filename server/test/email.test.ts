import net from 'node:net';
import { textDoc, type EmailSettings, type Issue } from '@worknest/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConfigError, loadEnv } from '../src/config/env';
import { createMailer, MailError, type Mail } from '../src/integrations/mail/mailer';
import { createEmailJob } from '../src/modules/notifications/email.service';
import { createTestApp, type Client, type TestApp } from './helpers';

const MINUTE = 60_000;
const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

describe('notifications by email', () => {
  let app: TestApp;
  let owner: Client;
  let ana: Client;
  let sent: Mail[];
  let failure: ((to: string) => MailError | null) | null;
  let job: ReturnType<typeof createEmailJob>;
  let projectId: string;
  beforeEach(async () => {
    sent = [];
    failure = null;
    job = createEmailJob();
    app = await createTestApp({
      mailer: {
        send(mail) {
          const error = failure?.(mail.to);
          if (error) return Promise.reject(error);
          sent.push(mail);
          return Promise.resolve();
        },
      },
    });
    owner = await app.owner();
    ana = await app.member(owner, 'Ana');
    projectId = (await owner.post('/projects', { key: 'work', name: 'Work' })).body.id;
  });
  const wait = (minutes: number) => (app.time.now = new Date(app.time.now.getTime() + minutes * MINUTE));
  const assign = async (title: string, to = ana) =>
    (await owner.post('/issues', { projectId, type: 'TASK', title, assigneeId: to.id }).expect(201))
      .body as Issue;

  it('sends one email about everything unread, once, also after a restart', async () => {
    await assign('Pay <b>invoices</b> & more');
    await assign('Second');
    expect(await job(app.ctx)).toBe(0); // Too fresh: there is still time to see it in Worknest.
    wait(2);
    expect(await job(app.ctx)).toBe(1);
    expect(sent).toHaveLength(1);
    const [mail] = sent;
    expect(mail).toMatchObject({ to: 'ana@example.com', subject: '2 updates in Acme' });
    expect(mail!.text).toContain('Olivia Owner assigned WORK-001 to you');
    expect(mail!.text).toContain(`${app.ctx.env.appUrl}/issues/WORK-002`);
    expect(mail!.html).toContain('Pay &#60;b&#62;invoices');
    expect(mail!.html).not.toContain('<b>invoices');

    await app.restart();
    wait(2);
    expect(await createEmailJob()(app.ctx)).toBe(0);
    await assign('Third');
    wait(2);
    await job(app.ctx);
    expect(sent.at(-1)!.subject).toBe('Olivia Owner assigned WORK-003 to you: Third');
  });

  it('leaves out what was read, what is old and people who left', async () => {
    await assign('Read');
    await ana.post('/notifications/read-all').expect(200);
    wait(2);
    expect(await job(app.ctx)).toBe(0);
    await assign('Old');
    wait(25 * 60);
    expect(await job(app.ctx)).toBe(0);
    await assign('Gone');
    await owner.delete(`/team/members/${ana.id}`).expect(200);
    wait(2);
    expect(await job(app.ctx)).toBe(0);
  });

  it('follows the choices of each person and never includes comment text', async () => {
    const settings = async (client: Client) =>
      (await client.get('/notifications/email')).body as EmailSettings;
    expect(await settings(ana)).toEqual({
      available: true,
      address: 'ana@example.com',
      topics: ['assigned', 'mentions', 'due'],
    });
    const issue = await assign('Quiet');
    wait(2);
    await job(app.ctx);
    const comment = () => owner.post(`/issues/${issue.id}/comments`, { body: textDoc('top secret') });
    await comment().expect(201);
    wait(2);
    expect(await job(app.ctx)).toBe(0);

    await ana.put('/notifications/email', { topics: ['comments'] }).expect(200);
    expect((await settings(ana)).topics).toEqual(['comments']);
    expect((await settings(owner)).topics).toContain('assigned');
    expect(code(await ana.put('/notifications/email', { topics: ['spam'] }))).toBe('VALIDATION_FAILED');
    expect(await job(app.ctx)).toBe(1);
    expect(sent.at(-1)!.text).toContain('commented on WORK-001');
    expect(JSON.stringify(sent.at(-1))).not.toContain('top secret');
    // Nobody else learns what a person chose.
    expect(JSON.stringify((await owner.get('/team/members')).body)).not.toContain('emailTopics');
  });

  it('tries again later after a failure, with growing pauses, and loses nothing', async () => {
    const ben = await app.member(owner, 'Ben');
    await assign('For Ana');
    await assign('For Ben', ben);
    wait(2);
    failure = (to) => (to.startsWith('ana') ? new MailError('recipient', 'refused') : null);
    expect(await job(app.ctx)).toBe(1);
    expect(sent.map((m) => m.to)).toEqual(['ben@example.com']);
    failure = null;
    wait(1);
    expect(await job(app.ctx)).toBe(0);
    wait(1);
    expect(await job(app.ctx)).toBe(1);

    let attempts = 0;
    failure = () => (attempts++, new MailError('server', 'down'));
    await assign('One');
    await assign('Two', ben);
    for (let minutes = 0; minutes < 60; minutes += 2) {
      wait(2);
      await job(app.ctx);
    }
    // One question to the server each time, at about 2, 4, 8, 16 and 32 minutes after the previous one.
    expect(attempts).toBeLessThanOrEqual(6);
    failure = null;
    wait(60);
    expect(await job(app.ctx)).toBe(2);
  });

  it('sends a test email to the owner only', async () => {
    expect(code(await ana.post('/notifications/email/test'))).toBe('FORBIDDEN');
    await owner.post('/notifications/email/test').expect(200);
    expect(sent).toMatchObject([{ to: 'owner@example.com', subject: 'Test email from Acme' }]);
    failure = () => new MailError('server', 'The mail server cannot be reached');
    const res = await owner.post('/notifications/email/test').expect(502);
    expect(res.body.error).toMatchObject({
      code: 'EMAIL_FAILED',
      message: 'The mail server cannot be reached',
    });
  });

  it('works without a mail server', async () => {
    const plain = await createTestApp();
    const client = await plain.owner();
    expect((await client.get('/notifications/email')).body.available).toBe(false);
    expect(code(await client.post('/notifications/email/test'))).toBe('EMAIL_OFF');
    expect(await job(plain.ctx)).toBe(0);
  });
});

describe('mailer', () => {
  const servers: net.Server[] = [];
  afterEach(() => servers.splice(0).forEach((s) => s.close()));

  /** Speaks just enough SMTP to receive a message. Nothing leaves this computer. */
  async function fakeServer(answers: Record<string, string> = {}) {
    const received = { envelope: [] as string[], data: '' };
    const server = net.createServer((socket) => {
      let reading = false;
      socket.on('error', () => undefined);
      socket.write('220 fake\r\n');
      socket.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (reading) {
          received.data += text;
          if (received.data.endsWith('\r\n.\r\n')) {
            reading = false;
            socket.write('250 ok\r\n');
          }
          return;
        }
        for (const line of text.split('\r\n').filter(Boolean)) {
          const command = line.slice(0, 4).toUpperCase();
          if (command === 'MAIL' || command === 'RCPT') received.envelope.push(line);
          if (command === 'DATA') reading = true;
          socket.write(`${answers[command] ?? (command === 'DATA' ? '354 go' : '250 ok')}\r\n`);
          if (command === 'QUIT') socket.end();
        }
      });
    });
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return { received, port: (server.address() as net.AddressInfo).port };
  }
  const mail = { to: 'ana@example.com', subject: 'Hello', text: 'plain text', html: '<p>html text</p>' };
  const config = (port: number) => ({
    host: '127.0.0.1',
    port,
    login: null,
    from: 'Worknest <w@example.com>',
  });

  it('delivers text and HTML to one address', async () => {
    const { received, port } = await fakeServer();
    await createMailer(config(port)).send(mail);
    expect(received.envelope.join()).toContain('<ana@example.com>');
    expect(received.envelope).toHaveLength(2);
    for (const part of ['Subject: Hello', 'plain text', '<p>html text</p>', 'Auto-Submitted'])
      expect(received.data).toContain(part);
  });

  it('tells a refused address from a server that does not work, without naming addresses', async () => {
    const refusing = await fakeServer({ RCPT: '550 no ana@example.com here' });
    const refused = await createMailer(config(refusing.port))
      .send(mail)
      .catch((e: unknown) => e as MailError);
    expect(refused).toMatchObject({ name: 'MailError', scope: 'recipient' });
    expect((refused as MailError).message).not.toContain('@');
    await expect(createMailer(config(1)).send(mail)).rejects.toMatchObject({ scope: 'server' });
  });

  it('never sends a password over an unencrypted connection', async () => {
    const { received, port } = await fakeServer();
    const mailer = createMailer({ ...config(port), login: { user: 'me', password: 'secret' } });
    await expect(mailer.send(mail)).rejects.toMatchObject({ scope: 'server' });
    expect(received.envelope).toEqual([]);
  });

  it('checks the settings', () => {
    expect(loadEnv({ RENDER_EXTERNAL_URL: 'https://w.onrender.com' }).appUrl).toBe('https://w.onrender.com');
    expect(
      loadEnv({ APP_URL: 'https://own.test', RENDER_EXTERNAL_URL: 'https://w.onrender.com' }).appUrl,
    ).toBe('https://own.test');
    expect(loadEnv({}).mail).toBeNull();
    const base = { SMTP_HOST: 'smtp.example.com', SMTP_USER: 'me@example.com', SMTP_PASSWORD: 'x' };
    expect(loadEnv(base).mail).toMatchObject({ port: 587, from: 'me@example.com' });
    expect(() => loadEnv({ ...base, SMTP_PASSWORD: '' })).toThrow(ConfigError);
    expect(() => loadEnv({ SMTP_HOST: 'smtp.example.com' })).toThrow(/MAIL_FROM/);
  });
});
