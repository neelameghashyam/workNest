# API

Base path: `/api/v1`. Requests and answers are JSON, except file uploads and downloads. The exact shapes are in `shared/src/requests.ts` (input) and `shared/src/views.ts` (output).

## Conventions

**Signing in.** The session cookie identifies the user. Ids of people acting are never read from the request.

**Changes.** Every `POST`, `PUT`, `PATCH` and `DELETE` needs an `Origin` header from the allowed list and, once signed in, the header `X-CSRF-Token` with the value from `GET /auth/me`.

**Versions.** Editing a project, issue, sprint or comment requires the `version` the edit is based on. A different version on the server leads to `409 VERSION_CONFLICT`.

**Success means saved.** An answer with a 2xx status is sent only after the storage has confirmed the change.

**Errors** always look like this:

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "title: Required",
    "details": { "fields": { "title": "Required" } }
  }
}
```

| Status | Codes                                                                                           | Meaning                                                 |
| ------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| 400    | `VALIDATION_FAILED` and rule codes such as `TRANSITION_NOT_ALLOWED`, `PARENT_REQUIRED`          | The request breaks a rule                               |
| 401    | `UNAUTHENTICATED`                                                                               | Not signed in, or the session ended                     |
| 403    | `FORBIDDEN`, `BAD_ORIGIN`, `BAD_CSRF_TOKEN`                                                     | Not allowed                                             |
| 404    | `NOT_FOUND`                                                                                     | Does not exist                                          |
| 409    | `VERSION_CONFLICT`, `STORAGE_CONFLICT`, `TEAM_FULL`, `KEY_TAKEN`, `PROJECT_ARCHIVED` and others | Does not fit the current state. Reload and decide again |
| 413    | `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE`                                                           | Over 10 MB for files or 2 MB for JSON                   |
| 429    | `RATE_LIMITED`                                                                                  | Too many requests                                       |
| 503    | `STORAGE_UNAVAILABLE`                                                                           | Nothing was saved. Trying again is fine                 |
| 503    | `WRITES_PAUSED`                                                                                 | An earlier change is being completed. Nothing was saved |

## Auth

| Method and path             | Purpose                                                       |
| --------------------------- | ------------------------------------------------------------- |
| `GET /auth/status`          | Whether someone is signed in and the workspace exists. Public |
| `GET /auth/google?returnTo` | Starts Google sign-in                                         |
| `GET /auth/google/callback` | Return address for Google                                     |
| `POST /auth/bootstrap`      | Creates the workspace: `token`, `workspaceName`, `timezone`   |
| `GET /auth/me`              | Member, workspace, settings and CSRF token                    |
| `POST /auth/logout`         | Ends this session                                             |
| `POST /auth/logout-all`     | Ends all sessions of the user                                 |
| `POST /auth/dev`            | Development only: `email`, `name`                             |

## Team

| Method and path                     | Who     | Purpose                                          |
| ----------------------------------- | ------- | ------------------------------------------------ |
| `GET /team/members`                 | All     | Everyone, including removed people               |
| `GET /team/members/:id`             | All     | One person                                       |
| `GET /team/stats`                   | All     | Seats and workload                               |
| `PATCH /team/members/:id`           | Owner   | `status`, `weeklyCapacityMinutes`                |
| `DELETE /team/members/:id`          | Owner   | Ends access and unassigns open issues            |
| `GET /team/invitations`             | Owner   | All invitations                                  |
| `POST /team/invitations`            | Owner   | `email`. The answer contains the link, only once |
| `POST /team/invitations/:id/revoke` | Owner   | Withdraws an invitation                          |
| `POST /team/invitations/preview`    | Invited | `token`. Who invites to what                     |
| `POST /team/invitations/accept`     | Invited | `token`. Needs a verified Google account         |

## Settings

| Method and path             | Who   | Purpose                                                                                 |
| --------------------------- | ----- | --------------------------------------------------------------------------------------- |
| `GET /settings`             | All   | Workspace and settings                                                                  |
| `PATCH /settings/workspace` | Owner | `name`, `timezone`, `weekStartsOn`                                                      |
| `PATCH /settings/config`    | Owner | Names, types, labels, WIP limits, transitions, reminders, invitations, sprints, backups |

## Projects and issues

Projects and issues can be addressed by id or key.

| Method and path                    | Purpose                                                                                                                                                                                                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /projects`                    | All projects with counters                                                                                                                                                                                                  |
| `POST /projects`                   | `key` and `name`, optionally the other fields                                                                                                                                                                               |
| `GET /projects/:id`                | One project                                                                                                                                                                                                                 |
| `PUT /projects/:id`                | Changes the given fields. `status` archives and restores                                                                                                                                                                    |
| `DELETE /projects/:id`             | Archives. Nothing is deleted                                                                                                                                                                                                |
| `GET /issues`                      | List without long texts. Filters below                                                                                                                                                                                      |
| `POST /issues`                     | `projectId`, `type`, `title`, optionally the other fields and `attachmentIds`                                                                                                                                               |
| `GET /issues/:id`                  | Everything about one issue                                                                                                                                                                                                  |
| `PUT /issues/:id`                  | Changes the given fields                                                                                                                                                                                                    |
| `DELETE /issues/:id`               | Moves the issue and what belongs to it to the trash. Returns the trash item                                                                                                                                                 |
| `POST /issues/bulk`                | `issueIds` (200 at most) and `change`: `status`, `priority`, `assigneeId`, `sprintId`, `epicId`, `addLabels`, `removeLabels`. One save. Returns `changed` and `skipped` with a reason for each issue that was left as it is |
| `POST /issues/bulk-delete`         | `issueIds`. Returns `deleted` (trash items) and `skipped`                                                                                                                                                                   |
| `GET /trash`                       | Deleted issues, newest first                                                                                                                                                                                                |
| `POST /trash/:id/restore`          | Brings the issue back. `notes` says what could not be restored exactly                                                                                                                                                      |
| `POST /trash/restore`              | `ids`. Restores several in the given order. Returns `restored` and `skipped`                                                                                                                                                |
| `DELETE /trash/:id`                | Owner only. Removes the issue and its files for good                                                                                                                                                                        |
| `PATCH /issues/:id/status`         | `status`, optionally `beforeId` and `afterId`: the issues directly above and below the new position                                                                                                                         |
| `PATCH /issues/:id/assignee`       | `assigneeId` or `null`                                                                                                                                                                                                      |
| `POST /issues/:id/links`           | `type`, `issueId`                                                                                                                                                                                                           |
| `DELETE /issues/:id/links/:linkId` | Removes a link from either side                                                                                                                                                                                             |
| `GET /issues/:id/comments`         | Comments                                                                                                                                                                                                                    |
| `POST /issues/:id/comments`        | `body` as rich text                                                                                                                                                                                                         |
| `GET /issues/:id/activity`         | History, newest first                                                                                                                                                                                                       |
| `GET /issues/:id/worklogs`         | Time entries                                                                                                                                                                                                                |
| `POST /issues/:id/worklogs`        | `minutes`, `date`, `note`                                                                                                                                                                                                   |
| `PUT /comments/:id`                | `body`, `version`                                                                                                                                                                                                           |
| `DELETE /comments/:id`             | Deletes a comment                                                                                                                                                                                                           |

Filters of `GET /issues`: `projectId`, `status`, `type`, `priority`, `assigneeId`, `label`, `component`, `epicId` (comma separated lists; `assigneeId=none` means unassigned, `epicId=none` means without an epic; an epic is found together with its issues and their subtasks), `sprintId` (`none` means backlog), `parentId`, `overdue`, `open`, `q`, `sort` and `order`.

## Sprints

Members need the permission from the settings to change sprints. Planning issues into sprints is open to everyone.

| Method and path               | Purpose                                                         |
| ----------------------------- | --------------------------------------------------------------- |
| `GET /sprints?projectId`      | Sprints with totals                                             |
| `POST /sprints`               | `projectId`, `name`, optionally `goal` and dates                |
| `POST /sprints/plan`          | Moves `issueIds` to `sprintId`, or to the backlog with `null`   |
| `GET /sprints/:id`            | One sprint                                                      |
| `GET /sprints/:id/burndown`   | Burndown by points and by issues                                |
| `PUT /sprints/:id`            | Changes name, goal and dates                                    |
| `PATCH /sprints/:id/start`    | `startDate`, `endDate`                                          |
| `PATCH /sprints/:id/complete` | `moveUnfinishedTo`: a planned sprint, or `null` for the backlog |
| `DELETE /sprints/:id`         | Deletes a planned sprint                                        |

## Time, files, history and notifications

| Method and path                  | Purpose                                                                                 |
| -------------------------------- | --------------------------------------------------------------------------------------- |
| `GET /worklogs`                  | Filters `from`, `to`, `projectId`, `memberId`, `issueId`                                |
| `PUT /worklogs/:id`              | Changes an entry                                                                        |
| `DELETE /worklogs/:id`           | Deletes an entry                                                                        |
| `POST /attachments`              | Form data: `file`, optionally `issueId` or `projectId`                                  |
| `GET /attachments/:id/content`   | The file. Images are shown, everything else downloads; `?download` forces it            |
| `DELETE /attachments/:id`        | Deletes a file                                                                          |
| `GET /activity`                  | Filters `projectId`, `issueId`, `actorId`, `before`, `limit`                            |
| `GET /notifications`             | Own notifications and the unread count                                                  |
| `PATCH /notifications/:id/read`  | Marks one as read                                                                       |
| `POST /notifications/read-all`   | Marks all as read                                                                       |
| `GET /notifications/email`       | Whether the server can send email, the own address and the chosen topics                |
| `PUT /notifications/email`       | `topics`: any of `assigned`, `mentions`, `due`, `comments`, `status`, `sprints`, `team` |
| `POST /notifications/email/test` | Owner only. Sends a test email to the owner. `EMAIL_FAILED` says what went wrong        |

## Dashboards, calendar, reports and search

| Method and path           | Purpose                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `GET /dashboard/personal` | Own open work, deadlines, time of the week and history                                                        |
| `GET /dashboard/team`     | Totals, workload, active sprints and history                                                                  |
| `GET /calendar`           | `from`, `to` (at most two months), `projectId`                                                                |
| `GET /reports`            | `from`, `to` (at most one year), `projectId`                                                                  |
| `GET /reports/time`       | Time by person, project and day                                                                               |
| `GET /reports/export.csv` | `report`: `projects`, `issues`, `workload`, `overdue`, `velocity` or `time`, plus the same period and project |
| `GET /search?q`           | Projects, issues, comments and people                                                                         |

## Storage and backups

All of these are for the owner.

| Method and path                 | Purpose                                                            |
| ------------------------------- | ------------------------------------------------------------------ |
| `GET /storage/status`           | Connection, space, queue, record counts and recovery log           |
| `POST /storage/recover`         | Completes interrupted changes now                                  |
| `POST /storage/rebuild-indexes` | Reads every file again                                             |
| `POST /storage/reset`           | `confirm` (the workspace name). Deletes everything for good        |
| `GET /backups`                  | List                                                               |
| `POST /backups`                 | Creates a backup                                                   |
| `POST /backups/import`          | Form data: `file`. JSON up to 100 MB, or a zip with attached files |
| `GET /backups/copy`             | State of the second copy                                           |
| `POST /backups/copy`            | Brings the second copy up to date now                              |
| `GET /backups/:id/archive`      | Zip with the backup and all attached files                         |
| `GET /backups/:id/download`     | The file                                                           |
| `GET /backups/:id/preview`      | Validation result and what a restore would change                  |
| `POST /backups/:id/restore`     | `confirm` (the workspace name) and `checksum` (from the preview)   |
| `DELETE /backups/:id`           | Deletes a backup                                                   |

## Health

`GET /health/live` and `GET /health/ready` are outside the base path and need no sign-in. See [deployment.md](deployment.md#monitoring).
