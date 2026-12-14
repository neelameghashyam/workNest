# Backup and restore

Backups are JSON files in the `backups` folder of the same Drive. They protect against mistakes inside Worknest. To be safe against losing the Google account as well, download one from time to time.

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
- **Attached files.** The backup has their details, not their content. The files stay in Drive, so they are still there after a restore unless someone deleted them.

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

Attached files cannot come back this way, because they were in the lost folder. The preview tells you how many are affected.

## Repairing

- **Storage → Rebuild indexes** reads every record again from its file. Use it when something in the Drive was changed or restored by hand.
- The recovery log on the same page lists completed interruptions, restores and rebuilds.
- Google Drive keeps earlier versions of each file for a while. They are a last resort for a single damaged record.
