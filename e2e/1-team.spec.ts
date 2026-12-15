import { expect, identify, MEMBER, OWNER, test, WORKSPACE } from './helpers';
import { SETUP_CODE } from './server';

test('the first visitor sets up the workspace with the code from the server log', async ({ page }) => {
  await page.goto('/projects');
  await expect(page).toHaveURL(/\/setup$/);
  await identify(page, OWNER);
  await page.getByLabel('Workspace name').fill(WORKSPACE);
  await page.getByLabel('Setup code').fill('a wrong code');
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByText(/setup code/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/setup$/);

  await page.getByLabel('Setup code').fill(SETUP_CODE);
  await page.getByRole('button', { name: 'Create workspace' }).click();
  await expect(page.getByText('Start with a project')).toBeVisible();
});

test('an invited person joins once, and nobody joins without an invitation', async ({ page, browser }) => {
  await page.goto('/login');
  await identify(page, OWNER);
  await page.getByRole('link', { name: 'Team', exact: true }).click();
  await page.getByRole('button', { name: 'Invite member' }).click();
  await page.getByLabel('Google account email').fill(MEMBER.email);
  await page.getByRole('button', { name: 'Create link' }).click();
  const link = await page.getByLabel('Invitation link').inputValue();
  await page.getByRole('button', { name: 'Done' }).click();

  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto('/login');
  await identify(stranger, { name: 'Sam Stranger', email: 'sam@example.com' });
  await expect(stranger.getByText(/invit/i).first()).toBeVisible();
  await stranger.goto('/projects');
  await expect(stranger).toHaveURL(/\/login/);
  await stranger.context().close();

  const invited = await (await browser.newContext()).newPage();
  await invited.goto(link);
  await identify(invited, MEMBER);
  // The token is gone from the address before anyone could copy or log it.
  expect(new URL(invited.url()).hash).toBe('');
  await invited.getByRole('button', { name: `Join as ${MEMBER.name}` }).click();
  await expect(invited.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await invited.context().close();

  const second = await (await browser.newContext()).newPage();
  await second.goto(link);
  await expect(second.getByRole('button', { name: /Join as/ })).toHaveCount(0);
  await second.context().close();

  await page.reload();
  await expect(page.getByText(MEMBER.name)).toBeVisible();
});

test('anyone can read the privacy policy', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Privacy policy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Privacy policy' })).toBeVisible();
});

test('members cannot reach what belongs to the owner', async ({ page }) => {
  await page.goto('/login');
  await identify(page, MEMBER);
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Backups' })).toHaveCount(0);
  await page.goto('/backups');
  await expect(page.getByText('This page does not exist')).toBeVisible();
  await page.goto('/settings?section=general');
  await expect(page.getByText('Only the workspace owner can change these settings.')).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toBeDisabled();
  // The server refuses as well, whatever the page shows.
  const status = await page.evaluate(async () => {
    const { csrfToken } = (await (await fetch('/api/v1/auth/me')).json()) as { csrfToken: string };
    const response = await fetch('/api/v1/settings/workspace', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
      body: JSON.stringify({ name: 'Taken over' }),
    });
    return response.status;
  });
  expect(status).toBe(403);
});
