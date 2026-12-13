# Architecture

```
Browser (React) ── HTTPS ──> Node.js server (Express) ──> Google Drive (JSON files)
                                   │
                                   └──> Google sign-in (OpenID Connect)
```

One Node.js process serves the web app and the API. It keeps every record in memory, answers reads from there and writes every change to Google Drive before it reports success.

## One server, on purpose

Google Drive has no transactions and no locks, so exactly one process may write. Never run two instances against the same Drive folder. Files that change behind the server's back are detected and lead to a conflict instead of an overwrite, but a second instance would not see new records of the first one until it restarts.

With four users and text-sized records this is plenty. The limits are memory, start-up time, and Drive's speed of a few hundred milliseconds per write.

## Packages

- `shared`: constants, Zod schemas of all records and requests, permission rules, rich text sanitizing, date helpers. It ships TypeScript sources; the server bundles them and Vite compiles them.
- `server`: `modules/` holds one folder per area (auth, team, projects, issues, sprints, notifications, activity, attachments, reports, settings, backups). Routes parse the request and check the role, services hold the rules. `integrations/storage` is the storage engine, `integrations/google-drive` the only code that talks to Drive.
- `client`: `features/` mirrors the server modules. `components/ui` holds the design system, `components/editor` the rich text editor, `app/` the shell and the routes.

## Storage engine

`DriveStorageService` is the only component that writes. Modules never touch files; they run a function inside a transaction:

```ts
storage.transact('rename project', (tx) => {
  const project = tx.get('projects', id);
  tx.put('projects', { ...project, name });
});
```

Transactions run one after another. Each one:

1. reads from memory and collects its changes
2. asks Drive for the revision of every file it is about to change. If one differs, the new content is loaded and the request fails with `409 STORAGE_CONFLICT`
3. writes a journal file that contains the complete result. A change to a single file skips this step, because one file is replaced as a whole anyway
4. writes the files, updates memory and only then answers the request
5. deletes the journal file before the next transaction starts

| What goes wrong                            | What happens                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Drive is slow or rate limits               | The call is repeated up to five times with growing pauses                                                       |
| Failure before the journal is written      | Nothing changed. The user sees `STORAGE_UNAVAILABLE` and can try again                                          |
| Failure after the journal is written       | The change is safe. The user sees `WRITE_DEFERRED`; it is completed every 15 seconds and before any other write |
| The server crashes halfway                 | The journal is replayed on the next start. Sequence numbers prevent newer data from being overwritten           |
| A create succeeded but the answer got lost | File ids are reserved in advance, so a repeated create replaces the same file                                   |

### Starting up

The folder listings are the source of truth. Saved indexes (`indexes/*.json`) contain the records together with the revision of each file, so only files whose revision differs are downloaded. Indexes are refreshed every five minutes and on shutdown. They can be deleted at any time; the next start simply takes longer.

### Drivers

| Driver         | Used for                                                |
| -------------- | ------------------------------------------------------- |
| `google-drive` | Production                                              |
| `local-disk`   | Development and end-to-end tests. Refused in production |
| `memory`       | Automated tests, including injected failures            |

## Scheduled jobs

Every 30 minutes the server checks whether today's backup exists and whether assignees need a reminder about due or overdue issues. Both jobs can run any number of times without doing anything twice. If the host puts the server to sleep, they run when it wakes up.

## Web app

- TanStack Query holds all server data and refreshes it every 30 seconds while a page is visible, so teammates' changes appear without a reload. There are no web sockets.
- Filters live in the address, so every view can be bookmarked and shared.
- Board and backlog moves show immediately and are rolled back when saving fails.
- Edits carry the version they are based on. If someone else was faster, the server answers `VERSION_CONFLICT` and nothing is overwritten.
- Pages, charts, the editor and the code highlighter are downloaded only when needed.
