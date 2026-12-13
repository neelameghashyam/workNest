/**
 * Connects Worknest to the Google Drive that will hold its data. Run once by the owner:
 *
 *   npm run drive:authorize
 *
 * It opens no access for signed-in members. The result is a refresh token that only the server gets.
 */
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { drive_v3 } from '@googleapis/drive';
import { config } from 'dotenv';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { DRIVE_SCOPE } from '../src/integrations/google-drive/google-drive-driver';

config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });
const print = (text: string) => process.stdout.write(`${text}\n`);

async function waitForCode(server: http.Server, state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Nobody answered within 10 minutes.')), 600_000);
    server.on('request', (req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const code = url.searchParams.get('code');
      const error = url.searchParams.get('error');
      if (url.searchParams.get('state') !== state || (!code && !error)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' });
      res.end(code ? 'Done. You can close this tab and go back to the terminal.' : 'Access was not granted.');
      clearTimeout(timer);
      if (code) resolve(code);
      else reject(new Error(`Google answered: ${error}`));
    });
  });
}

async function main() {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
  if (!clientId || !clientSecret)
    throw new Error('Set GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET in .env first.');

  const server = http.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  const auth = new OAuth2Client({ clientId, clientSecret, redirectUri: `http://127.0.0.1:${port}` });
  const { codeVerifier, codeChallenge } = await auth.generateCodeVerifierAsync();
  const state = randomBytes(24).toString('base64url');
  print('\nOpen this address and sign in with the Google account whose Drive should hold the data:\n');
  print(
    auth.generateAuthUrl({
      scope: DRIVE_SCOPE,
      access_type: 'offline',
      prompt: 'consent',
      state,
      code_challenge_method: CodeChallengeMethod.S256,
      ...(codeChallenge ? { code_challenge: codeChallenge } : {}),
    }),
  );
  try {
    const code = await waitForCode(server, state);
    const { tokens } = await auth.getToken({ code, codeVerifier });
    if (!tokens.refresh_token) throw new Error('Google sent no refresh token. Run this again.');
    if (!tokens.scope?.split(' ').includes(DRIVE_SCOPE))
      throw new Error('Access to Drive was not ticked on the consent screen. Run this again.');
    auth.setCredentials(tokens);
    const { data } = await new drive_v3.Drive({ auth }).about.get({ fields: 'user(emailAddress)' });
    print(`\nConnected to the Drive of ${data.user?.emailAddress ?? 'this account'}.`);
    print('Put these lines into .env, or into the settings of your host. Treat them like a password:\n');
    print(`STORAGE_DRIVER=google-drive\nGOOGLE_DRIVE_REFRESH_TOKEN=${tokens.refresh_token}\n`);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`\n${(error as Error).message}\n`);
  process.exit(1);
});
