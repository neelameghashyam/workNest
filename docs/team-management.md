# Team management

A workspace has exactly one owner and at most three active members. Both limits are enforced by the server inside the write queue, so two people accepting at the same moment cannot exceed them.

## Roles

| Action                                                  | Owner | Member                             |
| ------------------------------------------------------- | ----- | ---------------------------------- |
| See projects, issues, reports, the team and the history | Yes   | Yes                                |
| Create and edit projects and issues                     | Yes   | Yes                                |
| Comment, log time, upload files                         | Yes   | Yes                                |
| Plan, start and complete sprints                        | Yes   | Yes, unless turned off in settings |
| Archive or restore a project                            | Yes   | If they lead or created it         |
| Delete an issue                                         | Yes   | If they reported it                |
| Edit a comment                                          | Own   | Own                                |
| Restore an issue from the trash                         | Yes   | Own                                |
| Remove an issue from the trash for good                 | Yes   | No                                 |
| Delete a comment or a file                              | Yes   | Own                                |
| Change a time entry                                     | Yes   | Own                                |
| Invite, deactivate and reactivate people                | Yes   | No                                 |
| Change workspace and workflow settings                  | Yes   | No                                 |
| See storage, create and restore backups                 | Yes   | No                                 |

The rules live in `shared/src/permissions.ts`. The web app uses them to hide what is not allowed; the server uses them to decide.

## Inviting someone

1. Open Team and enter the Google email address of the person.
2. Copy the link and send it yourself. Worknest does not email invitations, and the link is shown only once.
3. The person opens it and signs in with that Google account.

Good to know:

- The link works once, only for that email address, and expires after 48 hours. Settings → Team changes the duration.
- An open invitation holds a seat. With two members and one open invitation, the team is full until it is revoked or expires.
- Only a hash of the link's secret is stored. If the link gets lost, revoke the invitation and send a new one.
- The secret follows the `#` in the address, which browsers do not send to servers, so it never shows up in access logs.

## Removing someone

Team → Remove from team ends all sessions of that person at once and unassigns their unfinished issues.

Nobody is ever deleted. Comments, time entries and history keep their author, and the person can be reactivated when a seat is free. The owner cannot be deactivated.

## Changing the owner

There is no transfer, because the owner's Drive holds the data. Moving to another account means starting a new installation, and backups can only be loaded by the same owner.
