# Implementation progress

| Area                                                                                 | State                                                      |
| ------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| Monorepo, TypeScript, linting, test runner                                           | Done                                                       |
| Shared schemas, permissions, rich text sanitizing                                    | Done                                                       |
| Storage engine: queue, journal, revision checks, indexes, recovery                   | Done                                                       |
| Server core: configuration, security headers, CSRF, rate limits, health checks       | Done                                                       |
| Google sign-in, sessions, owner setup                                                | Done, needs Google credentials for a live check            |
| Team, invitations, roles, four-user limit, settings (API)                            | Done                                                       |
| Projects, issues, comments, time entries, attachments, activity, notifications (API) | Done                                                       |
| Sprints, burndown, velocity, dashboards, calendar, reports, CSV, search (API)        | Done                                                       |
| Backups, restore, daily schedule, due date reminders, storage status (API)           | Done                                                       |
| Design system, app shell, themes, sign-in, setup, invitations and team screens       | Done                                                       |
| Rich text editor and renderer                                                        | Done                                                       |
| Projects, issue lists with filters, issue view, quick create, global search          | Done                                                       |
| Kanban board, backlog planning, sprints, burndown and velocity                       | Done                                                       |
| Dashboards, calendar, time tracking and reports with CSV export                      | Done                                                       |
| Notifications, activity, settings, storage status and backup screens                 | Done                                                       |
| Google Drive driver, tested against a simulated Drive API                            | Done, needs credentials to go live                         |
| End-to-end tests, accessibility checks and phone layouts                             | Done                                                       |
| Trash with 30-day restore                                                            | Done                                                       |
| Backups with attached files, second copy in another folder                           | Done                                                       |
| Faster saving: answer after the journal, changes saved together                      | Done                                                       |
| Epics on the board, in lists, filters and their progress                             | Done                                                       |
| Notifications by email with personal choices                                         | Done                                                       |
| Changing and deleting many issues at once                                            | Done                                                       |
| Docker image, Compose and Caddy configuration, documentation                         | Done, image not built yet because Docker was not available |
