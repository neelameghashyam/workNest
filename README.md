# Worknest

Private project management and issue tracking for a team of up to four people: one owner and at most three members.
Everyone signs in with Google. All data is stored as JSON files in the owner's Google Drive, so there is no database to run.

## What it does

- Projects, epics, stories, tasks, bugs and subtasks with links, labels, components and attachments
- Kanban board, backlog, sprints, burndown and velocity
- One rich text editor for descriptions, acceptance criteria, sprint goals and comments
- Time tracking, calendar, personal and team dashboards, reports with CSV export
- Comments with mentions, notifications and a complete activity history
- Invitations, roles, workflow settings, light and dark theme
- Trash that keeps deleted issues for 30 days
- Daily and manual backups with checksums and a restore preview

## Run it locally

Node.js 22.13 or newer is required. No Google account is needed for development.

```bash
npm install
cp .env.example .env
npm run dev
```

1. Open http://localhost:5173. The first visit leads to the setup page.
2. Use the development sign-in with any name and email address.
3. Enter the setup code that the API printed in the terminal.

Data goes to `server/.data`. Delete that folder to start over.

| Command                   | What it does                                      |
| ------------------------- | ------------------------------------------------- |
| `npm run dev`             | API on port 4000 and web app on port 5173         |
| `npm run check`           | Type checks, linting, unit and integration tests  |
| `npm run test:e2e`        | Builds the app and runs the Playwright tests      |
| `npm run build`           | Production build of the web app and the server    |
| `npm start`               | Runs the production build                         |
| `npm run drive:authorize` | Connects the Google Drive that will hold the data |

The end-to-end tests need a browser once: `npx playwright install chromium`.

## Put it online

1. Create the Google credentials: [docs/google-drive-setup.md](docs/google-drive-setup.md)
2. Deploy one server: [docs/deployment.md](docs/deployment.md)

## Structure

| Folder   | Contents                                                         |
| -------- | ---------------------------------------------------------------- |
| `client` | React web app, organized by feature                              |
| `server` | Express API, storage engine, Google Drive driver, scheduled jobs |
| `shared` | Types, validation schemas, permissions and rules used by both    |
| `e2e`    | Playwright tests                                                 |
| `deploy` | Docker Compose and Caddy configuration                           |
| `docs`   | Documentation                                                    |

## Documentation

- [Architecture](docs/architecture.md)
- [Authentication](docs/authentication.md)
- [Team management](docs/team-management.md)
- [Google setup](docs/google-drive-setup.md)
- [Data models](docs/data-models.md)
- [API](docs/api-specification.md)
- [Rich text editor](docs/rich-text-editor.md)
- [Deployment](docs/deployment.md)
- [Backup and restore](docs/backup-and-restore.md)
- [Security](docs/security.md)
- [Implementation progress](docs/implementation-progress.md)
