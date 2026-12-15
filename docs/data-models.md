# Data models

The Zod schemas in `shared/src/records.ts` are the definition. Every record is checked against them before it is written and after it is read. This page explains the structure and the rules behind it.

## Files

Each record is one file named `<id>.json`, wrapped in an envelope:

```json
{
  "schemaVersion": 1,
  "store": "issues",
  "id": "iss_Qm9vZ2xlIGRyaXZl",
  "seq": 1042,
  "savedAt": "2026-05-04T09:12:33.120Z",
  "data": {}
}
```

`seq` grows with every write. It makes replaying the journal safe and decides which copy wins if a file exists twice.

| Folder                   | Record            | One file per                            |
| ------------------------ | ----------------- | --------------------------------------- |
| `system/workspace.json`  | Workspace         | Installation                            |
| `system/app-config.json` | Settings          | Installation                            |
| `system/sessions`        | Session           | Session, named by the hash of its token |
| `system/recovery-log`    | Recovery event    | Event                                   |
| `system/journal`         | Unfinished change | Change. Normally empty                  |
| `members`                | Member            | Person                                  |
| `invitations`            | Invitation        | Invitation                              |
| `projects`               | Project           | Project                                 |
| `issues`                 | Issue             | Issue                                   |
| `sprints`                | Sprint            | Sprint                                  |
| `comments`               | Comment           | Comment                                 |
| `worklogs`               | Time entry        | Entry                                   |
| `activity`               | History           | Day (UTC), only ever extended           |
| `notifications`          | Inbox             | Person, newest 200                      |
| `attachments/records`    | Attachment        | File                                    |
| `attachments/files`      | The file itself   | File                                    |
| `trash`                  | Deleted issue     | Deletion, for 30 days                   |
| `indexes`                | Copies of records | Folder. Can be deleted at any time      |

Ids are random and never reused. Times are UTC in ISO 8601 format. Plain dates (`YYYY-MM-DD`) such as due dates have no time zone; "today" is decided by the time zone of the workspace.

`version` starts at 1 and grows with every edit of a project, issue, sprint or comment. Editors send back the version they started from, which is how two people are kept from overwriting each other.

## Project

| Field                  | Notes                                                              |
| ---------------------- | ------------------------------------------------------------------ |
| `key`                  | 2–10 capital letters or digits, unique, cannot be changed later    |
| `name`, `description`  | The description is rich text                                       |
| `status`               | `PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED`            |
| `leadId`               | An active member                                                   |
| `startDate`, `endDate` | Optional                                                           |
| `components`           | Names that issues of this project can use                          |
| `issueCounter`         | Number of the last issue. Only grows, so a key is never used twice |

An archived project is read-only. It cannot be archived while a sprint is running. Projects are never deleted.

## Issue

| Field                               | Notes                                                                    |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `key`                               | For example `WEB-042`                                                    |
| `type`                              | `EPIC`, `STORY`, `TASK`, `BUG`, `FEATURE`, `IMPROVEMENT`, `SUBTASK`      |
| `title`                             | Up to 200 characters                                                     |
| `description`, `acceptanceCriteria` | Rich text                                                                |
| `status`                            | `BACKLOG`, `TO_DO`, `IN_PROGRESS`, `IN_REVIEW`, `TESTING`, `DONE`        |
| `priority`                          | `URGENT`, `HIGH`, `MEDIUM`, `LOW`, `NONE`                                |
| `assigneeId`, `reporterId`          | The reporter is whoever created the issue                                |
| `estimateMinutes`, `storyPoints`    | Optional                                                                 |
| `parentId`                          | See below                                                                |
| `sprintId`                          | Empty means backlog                                                      |
| `links`                             | `BLOCKS`, `RELATES_TO`, `DUPLICATES`. Stored on one issue, shown on both |
| `rank`                              | Position within the project, shared by board and backlog                 |
| `completedAt`                       | Set when the issue reaches `DONE`, cleared when it is reopened           |

- Epics contain ordinary issues, ordinary issues contain subtasks. Subtasks always need a parent.
- A subtask belongs to the epic of its parent. The progress of an epic counts its issues and their story points, but not their subtasks.
- Epics and subtasks are not planned into sprints themselves.
- Deleting an issue moves it to the trash together with its subtasks, comments, time entries and files. Children of an epic stay and lose their parent.
- For 30 days it can be restored with everything, including links and children. What no longer fits, such as a completed sprint, is left out and reported. After that a daily job removes it and its files.

The settings can rename statuses, types and priorities and switch types off. The stored values stay the same.

## Sprint

`PLANNED` → `ACTIVE` → `COMPLETED`. A project has at most one active sprint.

- Starting needs both dates and at least one issue, and stores the issues in `committedIssueIds`.
- While the sprint runs, every issue added or removed goes into `scopeLog`, which the burndown needs.
- Completing stores the final numbers and the burndown in `result`. Unfinished issues move to the backlog or to a planned sprint. The result never changes afterwards, even if issues do.
- Only a planned sprint can be deleted. Its issues return to the backlog.

## Time entry

Minutes (1 to 1440), a date that is not in the future, and a note of up to 500 characters.

## Attachment

`fileId` points to the stored file. Up to 10 MB each; allowed types: PNG, JPEG, GIF, WebP, PDF, TXT, LOG, MD, CSV, JSON, ZIP, DOCX, XLSX, PPTX.

## Rich text

Stored as Tiptap JSON, never as HTML. See [rich-text-editor.md](rich-text-editor.md).
