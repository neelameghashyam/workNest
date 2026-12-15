import { expect, OWNER, signIn, test, WORKSPACE } from './helpers';

// Runs last, because nothing is left for other tests afterwards.
test('the owner deletes everything and starts over', async ({ page }, info) => {
  await signIn(page, OWNER);
  await page.goto('/storage');
  await page.getByRole('button', { name: 'Reset…' }).click();
  const confirm = page.getByRole('button', { name: 'Delete everything' });
  await expect(confirm).toBeDisabled();
  const name = page.getByLabel(/to confirm/);
  await name.fill('Something else');
  await expect(confirm).toBeDisabled();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Reset…' }).click();
  await expect(name).toHaveValue('');
  await name.fill(WORKSPACE);
  await page.screenshot({ path: info.outputPath('reset-dialog.png') });
  await confirm.click();

  await expect(page.getByRole('heading', { name: 'Create your workspace' })).toBeVisible();
  await expect(page.getByText(/^Everything was deleted/)).toBeVisible();
  await expect(page.getByLabel('Setup code')).not.toHaveValue('');
  await page.screenshot({ path: info.outputPath('setup.png') });
  await page.getByLabel('Workspace name').fill('Second start');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Second start' })).toBeVisible();
  await page.goto('/projects');
  await expect(page.getByText('CP', { exact: true })).toHaveCount(0);
  await page.goto('/backups');
  await expect(page.getByRole('button', { name: 'Restore…' })).toHaveCount(0);
  await page.goto('/storage');
  await page.getByRole('button', { name: 'Reset…' }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('storage.png'), fullPage: true });
});
