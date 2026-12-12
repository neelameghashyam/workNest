# Worknest

Private project management and issue tracking for a team of up to four people.
One owner, at most three members, Google sign-in, and JSON files in the owner's Google Drive as the data store.

## Requirements

- Node.js 22.13 or newer

## Quick start

```bash
npm install
cp .env.example .env
npm run dev
```

| Command         | What it does                          |
| --------------- | ------------------------------------- |
| `npm run dev`   | API on :4000 and web app on :5173     |
| `npm run check` | Type checks, linting and tests        |
| `npm run build` | Production build of client and server |
| `npm start`     | Runs the production build             |

Progress is tracked in [docs/implementation-progress.md](docs/implementation-progress.md).
