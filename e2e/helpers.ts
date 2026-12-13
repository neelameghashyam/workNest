import { expect, test as base, type Page } from '@playwright/test';

export const OWNER = { name: 'Asha Verma', email: 'asha@example.com' };
export const MEMBER = { name: 'Ravi Menon', email: 'ravi@example.com' };
export const WORKSPACE = 'Northlight Studio';

/** Fails a test when the page reports an error, also when everything looked fine. */
export const test = base.extend<{ watch: void }>({
  watch: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // Refused requests are part of some tests and checked there.
        if (message.type() === 'error' && !message.text().includes('Failed to load resource'))
          errors.push(message.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function identify(page: Page, person: typeof OWNER) {
  await page.getByLabel('Email').fill(person.email);
  await page.getByLabel('Name').fill(person.name);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
}
export async function signIn(page: Page, person: typeof OWNER) {
  await page.goto('/login');
  await identify(page, person);
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
}
export async function choose(page: Page, field: string | RegExp, option: string | RegExp) {
  await page.getByRole('combobox', { name: field }).click();
  await page.getByRole('option', { name: option }).click();
}
/** Waits until the server has confirmed every change. */
export const saved = (page: Page) =>
  expect(page.getByRole('status').filter({ hasText: 'Saving' })).toHaveCount(0);
