# Deployment

Worknest is one Node.js process that serves the web app and the API. It needs no database and no permanent disk, because everything is stored in Google Drive.

## What the host must offer

- **Exactly one instance.** No autoscaling, and no `npm run dev` with the same Drive at the same time. Choose "recreate" or "stop first" for updates if the host offers it. A short overlap is tolerated: the new server reads the storage again two and five minutes after it starts.
- **A process that keeps running.** Serverless functions do not work. A host that puts idle apps to sleep does, but every wake-up takes longer, and reminders and daily backups wait until then.
- **HTTPS.** Either the host provides it or a reverse proxy such as Caddy does.
- **Node.js 22.13 or newer**, or Docker. 512 MB of memory is enough for a normal workspace.

Any small virtual server or container host fits. Free offers change, so check the current terms and plan for a few euros per month.

## Settings

| Variable                                                                             | Value                                                                                                      |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                           | `production`                                                                                               |
| `APP_URL`                                                                            | Public address, for example `https://worknest.example.com`                                                 |
| `PORT`                                                                               | Port the server listens on, 4000 by default. Many hosts set it themselves                                  |
| `TRUST_PROXY`                                                                        | Number of proxies in front of the server, usually `1`. Rate limits count per visitor only if this is right |
| `SESSION_SECRET`                                                                     | At least 32 random characters                                                                              |
| `OWNER_EMAIL`                                                                        | Google address of the owner                                                                                |
| `BOOTSTRAP_TOKEN`                                                                    | Optional setup code. Without it the server prints one in its log                                           |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                           | Client for signing in                                                                                      |
| `STORAGE_DRIVER`                                                                     | `google-drive`                                                                                             |
| `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN` | Client for storing data                                                                                    |
| `GOOGLE_DRIVE_ROOT_NAME`                                                             | Optional name of the Drive folder, `Worknest` by default                                                   |
| `BACKUP_COPY_DIR`                                                                    | Optional folder for a second copy of all backups, see [backup-and-restore.md](backup-and-restore.md)       |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`                  | Optional mail account for notifications, see below                                                         |
| `SESSION_TTL_DAYS`                                                                   | Optional, 14 by default                                                                                    |
| `LOG_LEVEL`                                                                          | Optional, `info` by default                                                                                |

[google-drive-setup.md](google-drive-setup.md) explains where the Google values come from. Create a session secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

In production the server checks all of this when it starts. It stops with a list of what is missing, and it also stops if `APP_URL` is not `https`, if the development sign-in is on or if data would go to the local disk.

## Email

Worknest sends notifications by email when `SMTP_HOST` is set. Any mail account that allows SMTP works:

| Variable                     | Value                                                                                 |
| ---------------------------- | ------------------------------------------------------------------------------------- |
| `SMTP_HOST`, `SMTP_PORT`     | Mail server. Port 587 by default, 465 also works                                      |
| `SMTP_USER`, `SMTP_PASSWORD` | Account. Gmail needs an app password (Google account → Security)                      |
| `MAIL_FROM`                  | Sender, such as `Worknest <worknest@example.com>`. Optional if the user is an address |

Restart the server, then open Settings → Notifications and press "Send a test email". The connection is always encrypted when a password is used.

Links in the emails start with `APP_URL`. While that is `localhost`, they only work on the computer that runs Worknest.

## Option A: a server with Docker

1. Point the DNS record of your domain to the server and open ports 80 and 443.
2. Get the code onto the server, create `.env` from `.env.example` and fill it in. Add one line: `DOMAIN=worknest.example.com`
3. Start it:

```bash
docker compose -f deploy/compose.yaml --env-file .env up -d --build
```

Caddy requests the certificate by itself. Show the log, which contains the setup code, with:

```bash
docker compose -f deploy/compose.yaml --env-file .env logs -f app
```

To update, get the new code and run the start command again. Compose stops the old container before it starts the new one.

## Option B: Render

`render.yaml` describes the service, so Render can create it from the GitHub repository and update it after every change to `main`.

1. Stop every other Worknest server that uses the same Drive.
2. Open `https://render.com/deploy?repo=https://github.com/<owner>/<repository>` and sign in with GitHub.
3. Enter the values Render asks for. They are the same as in your local `.env`. Render creates `SESSION_SECRET` itself, and `APP_URL` is the address of the service.
4. Copy the address of the service, such as `https://worknest.onrender.com`. In the Google Cloud console add `https://worknest.onrender.com/api/v1/auth/google/callback` to the redirect URIs of the **Web application** client.

Limits of the free plan (December 2026):

- It sleeps after 15 minutes without visitors, and waking up takes about a minute. Reminders, emails and daily backups wait until then.
- Ports 25, 465 and 587 are blocked. Email needs a paid plan or a mail service that also accepts `SMTP_PORT=2525`.
- There is no permanent disk, so `BACKUP_COPY_DIR` is of no use. Download backups instead.

## Option C: another container host

Build from the `Dockerfile` in the main folder, set the variables above as secrets, limit the service to one instance, and use `/health/ready` as the health check. Give the container at least 30 seconds to stop.

## Option D: Node.js without Docker

```bash
npm ci
npm run build
NODE_ENV=production npm start
```

Use a process manager such as systemd to restart it, and a reverse proxy for HTTPS. The server reads `.env` from the main folder.

## First start

1. Open `https://worknest.example.com`. It leads to the setup page.
2. Sign in with the account from `OWNER_EMAIL`.
3. Enter the setup code, name the workspace and choose its time zone.
4. Check Storage: it should show "Google Drive" and your account.
5. Create a backup, download it and invite your team.

## Monitoring

| Address         | Answer                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------ |
| `/health/live`  | 200 while the process runs. Use it to decide about restarts                                |
| `/health/ready` | 200 while storage works, 503 while it does not. Use it for alerts and for incoming traffic |

Do not restart the server automatically because of `/health/ready`. When Google Drive has a problem, a restart does not help; the server continues by itself.

Any uptime service can call `/health/ready` every few minutes. Logs are JSON lines on standard output, without cookies, tokens or request contents.

## Stopping

On `SIGTERM` the server stops accepting requests, finishes queued writes, saves its indexes and exits, which takes a few seconds. If it is killed instead, unfinished changes are completed on the next start.

## An extra layer: Tailscale

You can keep the server reachable only inside a Tailscale network. Google sign-in still works, because the redirect happens in the browser. Treat this as an addition: sign-in and permissions stay exactly as important.

## Data version

`system/schema-version.json` records the format of the stored data. An older version of Worknest refuses to open data written by a newer one, so download a backup before every update.
