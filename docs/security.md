# Security

## Who can do what

- Every request below `/api/v1` requires a signed-in member, except the sign-in, setup and invitation endpoints.
- Permissions are checked on the server. The web app hiding a button is a convenience, not protection.
- The acting person always comes from the session. Ids in a request are never trusted for this.
- Team limits and roles are checked inside the write queue, so parallel requests cannot get around them.

See [authentication.md](authentication.md) and [team-management.md](team-management.md).

## Requests

| Protection     | How                                                                                                               |
| -------------- | ----------------------------------------------------------------------------------------------------------------- |
| CSRF           | `SameSite=Lax` cookies, an allowed `Origin` for every change, and a token tied to the session                     |
| CORS           | Only `APP_URL` and the addresses in `CORS_ORIGINS`                                                                |
| Rate limits    | Per address and minute: 600 in general, 120 for sign-in, 10 for setup and backups, 20 for invitations, 40 uploads |
| Validation     | Every input is checked with a Zod schema, with limits for length and number                                       |
| Headers        | Strict content security policy without inline scripts, HSTS in production, no framing, no referrer                |
| Open redirects | After sign-in only paths inside Worknest are accepted                                                             |

## Content

- Rich text is rebuilt from an allowed list and never handled as HTML. See [rich-text-editor.md](rich-text-editor.md#safety).
- The type of an upload is decided by its extension and checked against its content. The type claimed by the browser is ignored.
- Only PNG, JPEG, GIF and WebP are shown in the browser. All other files are downloads, sent with `nosniff` and a sandbox policy.
- CSV exports neutralize cells that a spreadsheet would run as a formula.

## Secrets

| Secret                        | Where it is                                                            |
| ----------------------------- | ---------------------------------------------------------------------- |
| Drive refresh token           | Environment of the server. Never sent to a browser or written to Drive |
| OAuth client secrets          | Environment of the server                                              |
| Session and invitation tokens | Only their SHA-256 hashes are stored                                   |
| Google tokens from signing in | Used once to verify the identity, then dropped                         |

Cookies, tokens and request contents are kept out of the logs. Addresses are logged without their query.

`.env` is ignored by Git. If a secret leaks:

- Drive token: remove Worknest under https://myaccount.google.com/connections, run `npm run drive:authorize` again
- Client secret: create a new one in the Google Cloud console
- `SESSION_SECRET`: replace it and restart

## What is not protected

- **The Drive folder itself.** Files are not encrypted by Worknest. Whoever can open the owner's Google account can read and change everything. Use two-step verification for that account and do not share the folder.
- **The host.** Whoever controls the server can read the Drive token, which gives access to the Worknest files but not to the rest of the Drive.
- **Privacy within the team.** All members see all projects.

## History

Every change is recorded with person and time, and edited fields with their old and new values. The history can only be extended through Worknest, and a restore does not shorten it. It does not protect against someone who edits the files in Drive directly.

## Updates

Run `npm audit` now and then and after updating packages `npm run check` and `npm run test:e2e`.
