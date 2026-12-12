# Authentication

Signing in and access to Google Drive are two separate things with separate OAuth clients:

| Purpose      | OAuth client    | Who consents         | Scopes                 |
| ------------ | --------------- | -------------------- | ---------------------- |
| Signing in   | Web application | Every user           | `openid email profile` |
| Storing data | Desktop app     | Only the owner, once | `drive.file`           |

Members are never asked for access to their Drive and never get access to the owner's.

## Signing in

1. `GET /api/v1/auth/google` stores a random state, nonce and PKCE verifier in a signed cookie that lasts ten minutes and redirects to Google.
2. Google sends the browser back to `/api/v1/auth/google/callback`.
3. The server compares the state, exchanges the code and verifies the ID token: signature, issuer, audience, expiry, nonce and that the email address is verified.
4. A known, active member gets a session. Members are recognized by the permanent Google account id, not by their email address.
5. Anyone else gets a signed cookie that lasts ten minutes. It is good for two things only: accepting an invitation and setting up a new workspace.

There is no registration. Someone without an invitation sees a message and nothing else.

## First start

The first person to open a new installation is led to `/setup`. Creating the workspace needs

- the setup code, taken from `BOOTSTRAP_TOKEN` or, when that is empty, printed in the server log at every start, and
- the Google account named in `OWNER_EMAIL` (required in production).

This works exactly once. From then on the endpoint answers `ALREADY_INITIALIZED`.

## Sessions

- The cookie holds a random 256-bit token. It is `HttpOnly`, `SameSite=Lax`, and in production `Secure` with the `__Host-` prefix.
- Drive only stores the SHA-256 hash of the token, so reading the data files does not give anyone a usable session.
- Sessions last `SESSION_TTL_DAYS` (14 by default) and survive a restart of the server.
- The member behind a session is looked up on every request. Deactivating someone ends their access at once and deletes their sessions.
- Settings → Account offers signing out on all devices.

Changing `SESSION_SECRET` does not sign anyone out, but open pages need a reload because their request tokens change.

## Development sign-in

`AUTH_DEV_LOGIN=true` adds a form that accepts any name and email address, so several people can be simulated without Google. It uses the same code path after the identity is known. The server refuses to start in production while it is on.

## Sign-in errors

| Code             | Meaning                                                                  |
| ---------------- | ------------------------------------------------------------------------ |
| `CANCELLED`      | The consent screen was closed                                            |
| `NOT_A_MEMBER`   | The account has no invitation                                            |
| `DEACTIVATED`    | The owner removed this person's access                                   |
| `SIGN_IN_FAILED` | A check failed or ten minutes passed. The server log contains the reason |
