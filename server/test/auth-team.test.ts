import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair, type CryptoKey } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env';
import { GoogleIdentityProvider, verifyIdToken } from '../src/modules/auth/identity';
import { safeReturnTo } from '../src/modules/auth/auth.routes';
import { ORIGIN, SETUP_CODE, createTestApp, type Client, type TestApp } from './helpers';

const CLIENT_ID = 'client.apps.googleusercontent.com';

describe('Google ID token verification', () => {
  let key: CryptoKey;
  let otherKey: CryptoKey;
  let keys: ReturnType<typeof createLocalJWKSet>;
  beforeAll(async () => {
    const pair = await generateKeyPair('RS256');
    key = pair.privateKey;
    otherKey = (await generateKeyPair('RS256')).privateKey;
    keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), alg: 'RS256' }] });
  });

  const sign = (
    claims: Record<string, unknown> = {},
    o: { iss?: string; aud?: string; exp?: number; key?: CryptoKey } = {},
  ) =>
    new SignJWT({ email: 'Ana@Example.com', email_verified: true, name: 'Ana', nonce: 'n1', ...claims })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject('google-123')
      .setIssuer(o.iss ?? 'https://accounts.google.com')
      .setAudience(o.aud ?? CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime(o.exp ?? Math.floor(Date.now() / 1000) + 600)
      .sign(o.key ?? key);
  const verify = (token: string) => verifyIdToken(token, { clientId: CLIENT_ID, nonce: 'n1', keys });

  it('accepts a valid token', async () => {
    const token = await sign({ picture: 'https://lh3.googleusercontent.com/a/x' });
    expect(await verify(token)).toEqual({
      sub: 'google-123',
      email: 'ana@example.com',
      name: 'Ana',
      avatarUrl: 'https://lh3.googleusercontent.com/a/x',
    });
  });
  it('ignores avatars from other hosts', async () => {
    expect((await verify(await sign({ picture: 'https://evil.test/x.png' }))).avatarUrl).toBeNull();
    expect(
      (await verify(await sign({ picture: 'https://x.googleusercontent.com.evil.test/' }))).avatarUrl,
    ).toBeNull();
  });
  it('rejects bad tokens', async () => {
    const bad = {
      issuer: await sign({}, { iss: 'https://evil.test' }),
      audience: await sign({}, { aud: 'someone-else' }),
      expired: await sign({}, { exp: Math.floor(Date.now() / 1000) - 3600 }),
      unverified: await sign({ email_verified: false }),
      nonce: await sign({ nonce: 'other' }),
      party: await sign({ azp: 'someone-else' }),
      signature: await sign({}, { key: otherKey }),
      garbage: 'not.a.token',
    };
    for (const [name, token] of Object.entries(bad))
      await expect(verify(token), name).rejects.toMatchObject({ code: 'SIGN_IN_FAILED' });
  });

  it('runs the whole redirect flow with state, nonce and PKCE', async () => {
    let nonce = '';
    let tokenRequest = new URLSearchParams();
    const http = (async (_url: string, init: RequestInit) => {
      tokenRequest = init.body as URLSearchParams;
      return Response.json({ id_token: await sign({ nonce }) });
    }) as unknown as typeof fetch;
    const identity = new GoogleIdentityProvider(
      { clientId: CLIENT_ID, clientSecret: 's', redirectUri: `${ORIGIN}/api/v1/auth/google/callback` },
      http,
      keys,
    );
    const app = await createTestApp({ identity });
    const browser = app.anonymous();
    const begin = async () => {
      const start = await browser.get('/auth/google?returnTo=/setup');
      const url = new URL(start.headers.location as string);
      nonce = url.searchParams.get('nonce')!;
      return url.searchParams;
    };

    const params = await begin();
    expect(params.get('scope')).toBe('openid email profile');
    expect(params.get('code_challenge_method')).toBe('S256');
    const done = await browser.get(`/auth/google/callback?code=abc&state=${params.get('state')}`);
    expect(done.headers.location).toBe(`${ORIGIN}/setup`);
    expect(tokenRequest.get('code_verifier')).toBeTruthy();
    expect((await browser.get('/auth/status')).body).toMatchObject({
      authenticated: false,
      pendingIdentity: { email: 'ana@example.com' },
    });

    await begin();
    const forged = await browser.get('/auth/google/callback?code=abc&state=forged');
    expect(forged.headers.location).toBe(`${ORIGIN}/login?error=SIGN_IN_FAILED`);
    const replay = await browser.get(`/auth/google/callback?code=abc&state=${params.get('state')}`);
    expect(replay.headers.location).toContain('error=SIGN_IN_FAILED');
  });
});

describe('redirect targets', () => {
  it.each(['//evil.test', '/\\evil.test', 'https://evil.test', 'javascript:x', '', undefined])(
    'falls back to the home page for %j',
    (value) => expect(safeReturnTo(value)).toBe('/'),
  );
  it('keeps local paths', () =>
    expect(safeReturnTo('/issues/WORK-001?tab=x')).toBe('/issues/WORK-001?tab=x'));
});

describe('configuration', () => {
  it('refuses unsafe production settings', () => {
    expect(() =>
      loadEnv({ NODE_ENV: 'production', AUTH_DEV_LOGIN: 'true', APP_URL: 'http://x.test' }),
    ).toThrow(
      /APP_URL must use https[\s\S]*SESSION_SECRET[\s\S]*GOOGLE_CLIENT_ID[\s\S]*AUTH_DEV_LOGIN[\s\S]*google-drive/,
    );
  });
});

describe('sessions, team and permissions', () => {
  let app: TestApp;
  let owner: Client;
  beforeEach(async () => {
    app = await createTestApp();
    owner = await app.owner();
  });
  const invite = async (email: string) => {
    const res = await owner.post('/team/invitations', { email });
    expect(res.status).toBe(201);
    return (res.body.link as string).split('#')[1]!;
  };
  const code = (res: { body: { error?: { code: string } } }) => res.body.error?.code;

  it('initializes the workspace once, with the right code and account', async () => {
    const fresh = await createTestApp({ env: { OWNER_EMAIL: 'boss@example.com' } });
    const body = { token: SETUP_CODE, workspaceName: 'A', timezone: 'UTC' };
    expect((await fresh.anonymous().post('/auth/bootstrap', body)).status).toBe(401);
    const stranger = await fresh.devLogin('other@example.com');
    expect(code(await stranger.post('/auth/bootstrap', body))).toBe('NOT_OWNER_EMAIL');
    const boss = await fresh.devLogin('boss@example.com');
    expect(code(await boss.post('/auth/bootstrap', { ...body, token: 'wrong' }))).toBe('BAD_SETUP_CODE');
    expect((await boss.post('/auth/bootstrap', body)).status).toBe(201);
    const again = await fresh.devLogin('other@example.com');
    expect(code(await again.post('/auth/bootstrap', body))).toBe('ALREADY_INITIALIZED');
  });

  it('keeps outsiders away from workspace data', async () => {
    const outsider = await app.devLogin('stranger@example.com');
    for (const path of ['/auth/me', '/team/members', '/settings', '/team/stats'])
      expect((await outsider.get(path)).status, path).toBe(401);
  });

  it('stores only token hashes', async () => {
    const token = await invite('ana@example.com');
    const everything = [...app.driver.files.values()].map((f) => f.content.toString()).join('\n');
    expect(everything).not.toContain(token);
    expect(everything).toContain('tokenHash');
  });

  it('ends sessions on logout and expiry, and keeps them across restarts', async () => {
    await app.restart();
    expect((await owner.get('/auth/me')).status).toBe(200);

    const live = await app.devLogin('owner@example.com', 'Olivia Owner');
    expect((await live.post('/auth/logout')).status).toBe(204);
    expect((await live.get('/auth/me')).status).toBe(401);

    const expiring = await app.devLogin('owner@example.com', 'Olivia Owner');
    app.time.now = new Date(app.time.now.getTime() + 15 * 86_400_000);
    expect((await expiring.get('/auth/me')).status).toBe(401);
  });

  it('blocks cross-site requests and missing CSRF tokens', async () => {
    const csrf = owner.csrf;
    owner.csrf = '';
    expect(code(await owner.post('/team/invitations', { email: 'a@example.com' }))).toBe('BAD_CSRF_TOKEN');
    owner.csrf = csrf;
    const foreign = await owner.agent
      .post('/api/v1/team/invitations')
      .set('Origin', 'https://evil.test')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'a@example.com' });
    expect(code(foreign)).toBe('BAD_ORIGIN');
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('accepts an invitation exactly once and notifies the owner', async () => {
    const token = await invite('ana@example.com');
    const ana = await app.devLogin('ana@example.com', 'Ana');
    expect((await ana.post('/team/invitations/preview', { token })).body).toMatchObject({
      workspaceName: 'Acme',
      email: 'ana@example.com',
    });
    expect((await ana.post('/team/invitations/accept', { token })).status).toBe(201);
    await ana.refresh();
    expect(ana.session.member.role).toBe('MEMBER');
    expect(ana.session.member).not.toHaveProperty('googleSub');
    const reuse = await app.devLogin('other@example.com');
    expect(code(await reuse.post('/team/invitations/accept', { token }))).toBe('INVITE_USED');
    expect(app.storage.get('notifications', owner.id)!.items[0]!.type).toBe('MEMBER_JOINED');
  });

  it('rejects wrong accounts, unknown, expired and revoked invitations', async () => {
    const token = await invite('ana@example.com');
    const wrong = await app.devLogin('eve@example.com');
    expect(code(await wrong.post('/team/invitations/accept', { token }))).toBe('INVITE_EMAIL_MISMATCH');
    expect(code(await wrong.post('/team/invitations/accept', { token: 'z'.repeat(43) }))).toBe(
      'INVITE_INVALID',
    );
    expect((await app.anonymous().post('/team/invitations/accept', { token })).status).toBe(401);

    const list = (await owner.get('/team/invitations')).body as { id: string }[];
    expect((await owner.post(`/team/invitations/${list[0]!.id}/revoke`)).body.status).toBe('REVOKED');
    const ana = await app.devLogin('ana@example.com');
    expect(code(await ana.post('/team/invitations/accept', { token }))).toBe('INVITE_REVOKED');

    const second = await invite('ana@example.com');
    app.time.now = new Date(app.time.now.getTime() + 49 * 3_600_000);
    const late = await app.devLogin('ana@example.com');
    expect(code(await late.post('/team/invitations/accept', { token: second }))).toBe('INVITE_EXPIRED');
    const statuses = ((await owner.get('/team/invitations')).body as { status: string }[]).map(
      (i) => i.status,
    );
    expect(statuses.sort()).toEqual(['EXPIRED', 'REVOKED']);
  });

  it('prevents duplicate invitations', async () => {
    await invite('ana@example.com');
    expect(code(await owner.post('/team/invitations', { email: 'ANA@example.com ' }))).toBe(
      'ALREADY_INVITED',
    );
    expect(code(await owner.post('/team/invitations', { email: 'owner@example.com' }))).toBe(
      'ALREADY_MEMBER',
    );
  });

  it('never exceeds four active users, even under concurrent requests', async () => {
    const results = await Promise.all(
      ['a', 'b', 'c', 'd', 'e'].map((n) => owner.post('/team/invitations', { email: `${n}@example.com` })),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => code(r) === 'TEAM_FULL')).toHaveLength(2);

    const joined = await Promise.all(
      results
        .filter((r) => r.status === 201)
        .map(async (r) => {
          const client = await app.devLogin(r.body.invitation.email as string);
          return client.post('/team/invitations/accept', { token: (r.body.link as string).split('#')[1] });
        }),
    );
    expect(joined.map((r) => r.status)).toEqual([201, 201, 201]);
    expect((await owner.get('/team/stats')).body).toMatchObject({ activeUsers: 4, seatsAvailable: 0 });
    expect(code(await owner.post('/team/invitations', { email: 'z@example.com' }))).toBe('TEAM_FULL');
  });

  it('re-checks capacity when a member is reactivated', async () => {
    const ana = await app.member(owner, 'Ana');
    await owner.patch(`/team/members/${ana.id}`, { status: 'DEACTIVATED' }).expect(200);
    for (const n of ['Ben', 'Cal', 'Dee']) await app.member(owner, n);
    expect(code(await owner.patch(`/team/members/${ana.id}`, { status: 'ACTIVE' }))).toBe('TEAM_FULL');
  });

  it('cuts off a deactivated member immediately', async () => {
    const ana = await app.member(owner, 'Ana');
    expect((await ana.get('/team/members')).status).toBe(200);
    await owner.delete(`/team/members/${ana.id}`).expect(200);
    expect((await ana.get('/team/members')).status).toBe(401);
    const retry = await app.anonymous().post('/auth/dev', { email: 'ana@example.com', name: 'Ana' });
    expect(code(retry)).toBe('DEACTIVATED');
    await owner.patch(`/team/members/${ana.id}`, { status: 'ACTIVE' }).expect(200);
    expect((await app.devLogin('ana@example.com', 'Ana')).session.member.name).toBe('Ana');
  });

  it('reserves administration for the owner', async () => {
    const ana = await app.member(owner, 'Ana');
    const attempts = [
      ana.post('/team/invitations', { email: 'x@example.com' }),
      ana.get('/team/invitations'),
      ana.patch(`/team/members/${ana.id}`, { status: 'ACTIVE' }),
      ana.delete(`/team/members/${owner.id}`),
      ana.patch('/settings/config', { membersManageSprints: false }),
      ana.patch('/settings/workspace', { name: 'Mine' }),
    ];
    for (const res of await Promise.all(attempts)) expect(code(res)).toBe('FORBIDDEN');
    expect(code(await owner.delete(`/team/members/${owner.id}`))).toBe('OWNER_PROTECTED');
  });

  it('updates settings and records them', async () => {
    const res = await owner.patch('/settings/config', {
      invitationTtlHours: 24,
      wipLimits: { IN_PROGRESS: 3 },
    });
    expect(res.body).toMatchObject({ invitationTtlHours: 24, wipLimits: { IN_PROGRESS: 3 } });
    const bad = await owner.patch('/settings/workspace', { timezone: 'Mars/Base' });
    expect(code(bad)).toBe('VALIDATION_FAILED');
    const events = app.storage.all('activity').flatMap((s) => s.events);
    expect(events.at(-1)).toMatchObject({ type: 'CONFIG_UPDATED', actorId: owner.id });
  });

  it('reports storage trouble instead of pretending the change was saved', async () => {
    app.driver.failWhen((op) => op === 'put');
    const res = await owner.post('/team/invitations', { email: 'ana@example.com' });
    expect(res.status).toBe(503);
    expect(code(res)).toBe('STORAGE_UNAVAILABLE');
    expect(app.storage.all('invitations')).toHaveLength(0);
    app.driver.heal();
    await invite('ana@example.com');
  });
});
