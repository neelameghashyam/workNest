# Google setup

Worknest needs one Google Cloud project with two OAuth clients: one for signing in, one for storing data. Both are free to create. The menu names below follow the Google Cloud console and may move over time.

You do not need any of this for local development.

## 1. Create the project

1. Open https://console.cloud.google.com and create a project, for example "Worknest".
2. Under APIs & Services → Library, search for **Google Drive API** and enable it.

## 2. Configure the consent screen

Under APIs & Services → OAuth consent screen (also called Google Auth Platform):

1. Choose **External** as the audience, unless everyone belongs to the same Google Workspace organization.
2. Enter an app name and your email address.
3. Add these scopes: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` and `.../auth/drive.file`.
4. **Publish the app**, so its status is "In production".

Step 4 matters. While an app is in "Testing", Google ends the Drive authorization after seven days and Worknest loses access to its data until you connect it again. None of these scopes is sensitive or restricted, so publishing needs no review by Google. Publishing does not open Worknest to anyone: only invited people get in.

## 3. Client for signing in

Create credentials → OAuth client ID → **Web application**.

- Authorized redirect URI: `https://worknest.example.com/api/v1/auth/google/callback`, with your own address

Put the values into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

To try Google sign-in on your own computer, also add `http://localhost:5173/api/v1/auth/google/callback`.

## 4. Client for storing data

Create credentials → OAuth client ID → **Desktop app**.

Put the values into `GOOGLE_DRIVE_CLIENT_ID` and `GOOGLE_DRIVE_CLIENT_SECRET` in the `.env` file on your own computer, then run:

```bash
npm install
npm run drive:authorize
```

1. Open the address it prints and sign in as the **owner** of the Drive that will hold the data.
2. Tick the access to Google Drive and confirm.
3. Copy the two printed lines into the settings of your server.

`GOOGLE_DRIVE_REFRESH_TOKEN` works like a password for the Worknest files. Store it only in `.env` or in the secret settings of your host.

Keep using this client. Google ties files to the app that created them, so a client from another project cannot see the existing data.

## What Worknest can see

The `drive.file` scope only covers files that Worknest created itself. It cannot list or read anything else in the Drive.

## The folder

On the first start the server creates this structure in My Drive:

```
Worknest/
  system/         workspace, settings, sessions, journal, recovery log
  members/  invitations/  projects/  issues/  sprints/
  comments/  worklogs/  activity/  notifications/
  attachments/    records/ and files/
  indexes/        copies that make starting faster
  backups/        daily/ and manual/
```

- You may rename or move the main folder. Worknest finds its folders by an internal marker, not by name.
- Do not edit the JSON files by hand. The server notices changed files, but a broken file is skipped and reported.
- Do not share the folder. Anyone who can open it can read everything, whatever their role in Worknest.
- `GOOGLE_DRIVE_ROOT_NAME` selects the folder. Change it only to start a separate workspace, for example for testing.

If one of the folders is in the trash, the server refuses to start instead of beginning with an empty workspace. Restore the folder in Drive and start again.

## Problems

| Message                                           | What to do                                                                                             |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `redirect_uri_mismatch` on the Google page        | The address in step 3 must match `APP_URL` exactly, including `https`                                  |
| "Worknest has lost access to its storage account" | The authorization was withdrawn or expired. Run `npm run drive:authorize` again and restart the server |
| The same message again after a week               | The consent screen is still in "Testing". Publish it, then authorize once more                         |
| The log says the Drive API is not enabled         | Enable the Google Drive API in the same project and wait a few minutes                                 |
| "The storage account is full"                     | Free up space in the owner's Google account. Nothing is lost; saving works again afterwards            |
| Google sent no refresh token                      | Remove Worknest under https://myaccount.google.com/connections and run the command again               |

The owner sees the connection, the used space and recent recoveries in Worknest under Storage.
