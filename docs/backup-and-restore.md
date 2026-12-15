# Backup and restore

Backups are JSON files in the `backups` folder of the same Drive. They protect against mistakes inside Worknest. To be safe against losing the Google account as well, set up a second copy or download one with all attached files from time to time.

Only the owner can see, create, download and restore backups.

## Kinds

| Kind           | Created                                   | Kept          |
| -------------- | ----------------------------------------- | ------------- |
| Daily          | Once a day, unless turned off in settings | The last 14   |
| Manual         | With "Create backup"                      | Until deleted |
| Before restore | Automatically before anything is restored | The last 5    |

## Contents

Included: workspace, settings, members, projects, issues, sprints, comments, time entries, attachment records, the trash, notifications and the activity history.

Left out on purpose:

- **Sessions and invitations.** Restoring them could give access back to someone who lost it.
- **Attached files.** The backup in Drive has their details, not their content. The files stay in Drive, so they are still there after a restore unless someone deleted them. The download and the second copy contain them.

## Download

| Choice                          | Contents                                                              |
| ------------------------------- | --------------------------------------------------------------------- |
| Everything, with attached files | A zip with the backup, all attached files and a checksum for each one |
| Data only                       | The backup as a JSON file                                             |

Both can be added again with "Import file". A zip is checked completely first. Then attached files that are missing in Drive are added again, and nothing else changes until you restore.

## Second copy

Set `BACKUP_COPY_DIR` to the full path of a folder that does not depend on the Google account, such as another disk. After every daily and manual backup, Worknest copies the backup and all new attached files there.

- A backup appears in the folder only after all of its files are there.
- Existing files are never changed. Daily backups are kept for 14 days; manual ones and attached files stay.
- If the folder cannot be written, the backup itself still succeeds. The Backups page shows the problem, and Worknest tries again every 30 minutes.
- To use the copy, set the same folder in the new installation, import a JSON file from it and restore. Attached files are taken from the folder.
- With Docker, mount the folder into the container and make it writable for the user `node`.

Each file carries the workspace id and name, the data version, the creation time, the number of records and a SHA-256 checksum for every part and for the description itself.

## Restoring

1. Open Backups and choose Restore. A file from your computer can be added with "Import file" first.
2. Worknest checks the structure, all checksums, every record and whether the backup belongs to this workspace. A backup that fails any check cannot be restored.
3. Read the preview: what would be added, changed and removed, and which files are missing.
4. Type the name of the workspace to confirm.

Worknest then saves the current state as a backup of its own and restores in a single step. If the server stops halfway, it finishes the restore on the next start.

What a restore does:

| Data                                                                                  | Effect                                                                           |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Workspace, settings, projects, issues, sprints, comments, time entries, notifications | Replaced by the backup                                                           |
| Trash                                                                                 | Replaced by the backup. Backups from before there was a trash leave it alone     |
| Activity history                                                                      | Merged. Events that happened after the backup are kept                           |
| Members                                                                               | Access never changes. People who are only in the backup come back without access |

## Starting over in a new installation

If the Drive folder is lost, set up a new workspace with the same Google account, then import and restore the downloaded backup. This works only while the new workspace has no projects and only for the same owner. Members come back without access; reactivate them under Team.

Use the zip with attached files, or the second copy. A JSON file alone does not contain them; the preview then tells you how many are missing.

## Deleting everything

**Storage → Reset** deletes all files Worknest has stored in its Drive folder, including attached files, members and all backups, and leads to the setup page. Nothing goes to the trash of Google Drive, so this cannot be undone. The owner has to type the name of the workspace.

- Download a backup with all attached files first if you may need the data again.
- If the server stops or Google Drive fails halfway, Worknest deletes the rest by itself. Until then it accepts no changes.
- Files you put into the folder yourself stay, because Worknest cannot see them. So does the second copy of the backups in `BACKUP_COPY_DIR`.
- The setup code is filled in for you. If you come back later, take it from `BOOTSTRAP_TOKEN` or the server log.
- The account in `OWNER_EMAIL` has to be the one that is signed in. Otherwise the reset is refused.

## Repairing

- **Storage → Rebuild indexes** reads every record again from its file. Use it when something in the Drive was changed or restored by hand.
- The recovery log on the same page lists completed interruptions, restores and rebuilds.
- Google Drive keeps earlier versions of each file for a while. They are a last resort for a single damaged record.
