# Architecture

```
Browser (React) ── HTTPS ──> Node.js server (Express) ──> Google Drive (JSON files)
                                   │
                                   └──> Google sign-in (OpenID Connect)
```

One Node.js process serves the web app and the API. It keeps every record in memory, answers reads from there and reports a change as saved only after Google Drive has confirmed a complete copy of it.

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

Transactions run one after another, each on top of the result of the previous one. Those that arrive while a save is under way are saved together with the next one, up to 50 at a time. If one of them fails, the others are not affected. A save:

1. collects the changes in memory
2. writes a journal file that contains the complete result and, at the same time, asks Drive for the revision of every file it is about to change. If one differs, the journal is removed, the new content is loaded and the changes to that file fail with `409 STORAGE_CONFLICT`
3. updates memory and answers the requests
4. writes the files
5. deletes the journal file

A change to a single file needs no journal, because one file is replaced as a whole. It is answered after the file is written.

Because a transaction can run a second time after a conflict, it must only use `tx` and have no effects of its own.

Measured on a real Drive in December 2026, for a change to three files:

|                               | Files first, then answer | Answer after the journal |
| ----------------------------- | ------------------------ | ------------------------ |
| One save                      | 3.9 s                    | 2.1 s (usually 1.6 s)    |
| Eight at once, until all done | 50 s                     | 4.8 s                    |

The server logs `waitedMs`, `savedMs` and `filesMs` for every save.

| What goes wrong                            | What happens                                                                                                                                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Drive is slow or rate limits               | The call is repeated up to five times with growing pauses                                                                                                                            |
| Failure before the journal is written      | Nothing changed. The user sees `STORAGE_UNAVAILABLE` and can try again                                                                                                               |
| Failure after the journal is written       | The change is safe and stays visible. The files are written every 15 seconds and before any other save; until then new changes fail with `WRITES_PAUSED` and the owner sees an alert |
| The server crashes halfway                 | The journal is replayed on the next start, so every confirmed change is there. Sequence numbers prevent newer data from being overwritten                                            |
| A create succeeded but the answer got lost | File ids are reserved in advance, so a repeated create replaces the same file                                                                                                        |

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

## Email

Every two minutes a job looks for notifications that are unread, not emailed yet, between one minute and 24 hours old, and of a kind the person wants. Each person gets one email about all of them. They are marked in the inbox file right after the mail server accepted the message, so a restart repeats nothing and a crash at that exact moment repeats one email at most.

When the mail server does not answer, the job pauses for 2, 4, 8 … up to 60 minutes. When it refuses one address, only that person is paused. Emails name the issue and what happened, and never contain descriptions or comments.
