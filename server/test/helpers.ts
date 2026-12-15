import type { IncomingMessage, ServerResponse } from 'node:http';
import type { SessionInfo } from '@worknest/shared';
import type { Request, Response } from 'express';
import { pino } from 'pino';
import request, { type Agent } from 'supertest';
import { createApp } from '../src/app';
import { loadEnv } from '../src/config/env';
import type { AppContext } from '../src/context';
import { DriveStorageService } from '../src/integrations/storage/drive-storage-service';
import type { Mailer } from '../src/integrations/mail/mailer';
import { MemoryDriver } from '../src/integrations/storage/memory-driver';
import type { IdentityProvider } from '../src/modules/auth/identity';

export const ORIGIN = 'http://localhost:5173';
export const SETUP_CODE = 'setup-code-for-tests';
const handlers = new WeakMap<AppContext, ReturnType<typeof createApp>>();
function handlerFor(ctx: AppContext) {
  let handler = handlers.get(ctx);
  if (!handler) handlers.set(ctx, (handler = createApp(ctx)));
  return handler;
}
const api = (path: string) => `/api/v1${path}`;

export class Client {
  csrf = '';
  session!: SessionInfo;
  constructor(readonly agent: Agent) {}

  private send(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string) {
    const req = this.agent[method](api(path)).set('Origin', ORIGIN);
    return this.csrf ? req.set('X-CSRF-Token', this.csrf) : req;
  }
  get = (path: string) => this.send('get', path);
  post = (path: string, body?: object) => this.send('post', path).send(body);
  put = (path: string, body?: object) => this.send('put', path).send(body);
  patch = (path: string, body?: object) => this.send('patch', path).send(body);
  delete = (path: string) => this.send('delete', path);

  async refresh() {
    const res = await this.get('/auth/me');
    if (res.status !== 200) throw new Error(`not signed in: ${res.text}`);
    this.session = res.body as SessionInfo;
    this.csrf = this.session.csrfToken;
    return this;
  }
  get id() {
    return this.session.member.id;
  }
}

export interface TestApp {
  ctx: AppContext;
  driver: MemoryDriver;
  storage: DriveStorageService;
  time: { now: Date };
  anonymous(): Client;
  devLogin(email: string, name?: string): Promise<Client>;
  owner(): Promise<Client>;
  member(owner: Client, name: string): Promise<Client>;
  restart(): Promise<void>;
}

export async function createTestApp(
  options: {
    identity?: IdentityProvider;
    mailer?: Mailer;
    env?: Record<string, string>;
    driver?: MemoryDriver;
  } = {},
): Promise<TestApp> {
  const driver = options.driver ?? new MemoryDriver();
  const logger = pino({ level: 'silent' });
  // Wednesday, mid-month: keeps week and month arithmetic away from the edges.
  const time = { now: new Date('2026-06-17T10:00:00.000Z') };
  const env = loadEnv({
    NODE_ENV: 'test',
    SESSION_SECRET: 'x'.repeat(40),
    AUTH_DEV_LOGIN: 'true',
    ...options.env,
  });
  const open = async () => {
    const storage = new DriveStorageService({
      driver,
      logger,
      clock: () => time.now,
      retry: { attempts: 3, baseDelayMs: 1, maxDelayMs: 2 },
    });
    await storage.start();
    return storage;
  };
  const build = (storage: DriveStorageService): AppContext => ({
    env,
    logger,
    storage,
    identity: options.identity ?? null,
    mailer: options.mailer ?? null,
    clock: () => time.now,
    setupCode: SETUP_CODE,
  });

  const app: TestApp = {
    ctx: build(await open()),
    driver,
    get storage() {
      return app.ctx.storage;
    },
    time,
    // Looks up the current context on every request, so signed-in clients survive `restart`.
    anonymous: () =>
      new Client(
        request.agent((req: IncomingMessage, res: ServerResponse) =>
          handlerFor(app.ctx)(req as Request, res as Response),
        ),
      ),
    async devLogin(email, name = email.split('@')[0]!) {
      const client = app.anonymous();
      const res = await client.post('/auth/dev', { email, name });
      if (res.status !== 200) throw new Error(res.text);
      return (res.body as { member: boolean }).member ? client.refresh() : client;
    },
    async owner() {
      const client = await app.devLogin('owner@example.com', 'Olivia Owner');
      if (client.csrf) return client;
      const res = await client.post('/auth/bootstrap', {
        token: SETUP_CODE,
        workspaceName: 'Acme',
        timezone: 'UTC',
      });
      if (res.status !== 201) throw new Error(res.text);
      return client.refresh();
    },
    async member(owner, name) {
      const email = `${name.toLowerCase()}@example.com`;
      const invited = await owner.post('/team/invitations', { email });
      if (invited.status !== 201) throw new Error(invited.text);
      const token = (invited.body as { link: string }).link.split('#')[1];
      const client = await app.devLogin(email, name);
      const res = await client.post('/team/invitations/accept', { token });
      if (res.status !== 201) throw new Error(res.text);
      return client.refresh();
    },
    async restart() {
      await app.ctx.storage.stop();
      app.ctx = build(await open());
    },
  };
  return app;
}
