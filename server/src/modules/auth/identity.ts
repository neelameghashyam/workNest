import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { AppError } from '../../lib/errors';

export interface VerifiedIdentity {
  sub: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}

export interface IdentityProvider {
  authorizationUrl(input: { state: string; nonce: string; codeChallenge: string }): string;
  /** Exchanges the code and returns an identity only when every token check passes. */
  complete(input: { code: string; codeVerifier: string; nonce: string }): Promise<VerifiedIdentity>;
}

const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export const signInFailed = (cause?: unknown) => {
  const error = new AppError(401, 'SIGN_IN_FAILED', 'Google sign-in could not be verified. Try again.');
  error.cause = cause;
  return error;
};

/** Avatars are only loaded from Google's image host, matching the content security policy. */
export function safeAvatar(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && hostname.endsWith('.googleusercontent.com') ? url : null;
  } catch {
    return null;
  }
}

export async function verifyIdToken(
  idToken: string,
  options: { clientId: string; nonce: string; keys: JWTVerifyGetKey; now?: Date },
): Promise<VerifiedIdentity> {
  try {
    const { payload } = await jwtVerify(idToken, options.keys, {
      issuer: GOOGLE_ISSUERS,
      audience: options.clientId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat', 'sub', 'email', 'nonce'],
      clockTolerance: 30,
      ...(options.now ? { currentDate: options.now } : {}),
    });
    if (payload.nonce !== options.nonce) throw new Error('nonce mismatch');
    if (payload.azp !== undefined && payload.azp !== options.clientId) throw new Error('azp mismatch');
    if (payload.email_verified !== true) throw new Error('email not verified');
    if (!payload.sub || typeof payload.email !== 'string') throw new Error('incomplete token');
    const email = payload.email.toLowerCase();
    const name = typeof payload.name === 'string' && payload.name.trim() ? payload.name.trim() : email;
    return { sub: payload.sub, email, name: name.slice(0, 100), avatarUrl: safeAvatar(payload.picture) };
  } catch (error) {
    throw signInFailed(error);
  }
}

export class GoogleIdentityProvider implements IdentityProvider {
  private readonly keys: JWTVerifyGetKey;

  constructor(
    private readonly config: { clientId: string; clientSecret: string; redirectUri: string },
    private readonly http: typeof fetch = fetch,
    keys?: JWTVerifyGetKey,
  ) {
    this.keys = keys ?? createRemoteJWKSet(new URL(JWKS_URL));
  }

  authorizationUrl(input: { state: string; nonce: string; codeChallenge: string }) {
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      // Identity only. Drive access is authorized separately, by the owner, outside this flow.
      scope: 'openid email profile',
      state: input.state,
      nonce: input.nonce,
      code_challenge: input.codeChallenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return url.toString();
  }

  async complete(input: { code: string; codeVerifier: string; nonce: string }) {
    let idToken: unknown;
    try {
      const response = await this.http(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: input.code,
          code_verifier: input.codeVerifier,
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
          redirect_uri: this.config.redirectUri,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) throw new Error(`token endpoint answered ${response.status}`);
      idToken = ((await response.json()) as { id_token?: unknown }).id_token;
    } catch (error) {
      throw signInFailed(error);
    }
    if (typeof idToken !== 'string') throw signInFailed();
    return verifyIdToken(idToken, { clientId: this.config.clientId, nonce: input.nonce, keys: this.keys });
  }
}
