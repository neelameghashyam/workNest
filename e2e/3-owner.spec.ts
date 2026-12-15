import { expect, MEMBER, OWNER, saved, signIn, test, WORKSPACE } from './helpers';

test('a backup brings back what was changed since', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/backups');
  await page.getByRole('button', { name: 'Back up now' }).click();
  await expect(page.getByText('Backup created', { exact: true })).toBeVisible();

  await page.goto('/issues/CP-001');
  const title = page.getByRole('textbox', { name: 'Title' });
  await title.fill('Changed by mistake');
  await title.press('Enter');
  await saved(page);

  await page.goto('/backups');
  await page.getByRole('button', { name: 'Restore…' }).first().click();
  const confirm = page.getByRole('button', { name: 'Replace current data' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/to confirm/).fill(WORKSPACE);
  await confirm.click();
  await expect(page.getByText(/^Backup restored/)).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Before a restore' })).toBeVisible();
  await page.goto('/issues/CP-001');
  await expect(title).toHaveValue('Download an invoice as PDF');
});

test('a backup can be downloaded with all attached files and added again', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/backups');
  await expect(page.getByText(/only one copy/)).toBeVisible();
  const download = page.waitForEvent('download');
  await page
    .getByRole('button', { name: /^Download backup/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: /Everything/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^worknest-.*\.zip$/);
  await page.getByLabel('Backup file').setInputFiles(await file.path());
  await expect(page.getByText(/^Backup added/)).toBeVisible();
});

test('a file that is not a backup is refused', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/backups');
  const rows = page.getByRole('button', { name: 'Restore…' });
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();
  await page.getByLabel('Backup file').setInputFiles({
    name: 'notes.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"hello":"world"}'),
  });
  await expect(page.getByText(/not a Worknest backup/)).toBeVisible();
  expect(await rows.count()).toBe(before);
});

test('a member chooses what comes by email', async ({ page }) => {
  await signIn(page, MEMBER);
  await page.goto('/settings?section=notifications');
  await expect(page.getByText('This server does not send email yet.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send a test email' })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Mentions' })).toBeChecked();
  await page.getByRole('switch', { name: 'Comments' }).click();
  await page.getByRole('switch', { name: 'Due dates' }).click();
  await saved(page);
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Comments' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Due dates' })).not.toBeChecked();
});

test('settings reach every screen', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/settings?section=workflow');
  await page.getByLabel('Name of In review').fill('Code review');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect(page.getByText('Settings saved', { exact: true })).toBeVisible();
  await page.goto('/boards?project=CP');
  await expect(page.getByText('Code review').first()).toBeVisible();
});
