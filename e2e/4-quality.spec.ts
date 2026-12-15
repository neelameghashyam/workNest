import AxeBuilder from '@axe-core/playwright';
import { expect, OWNER, signIn, test } from './helpers';

const PAGES = [
  '/privacy',
  '/',
  '/?view=team',
  '/projects',
  '/projects/CP',
  '/my-issues',
  '/issues/CP-001',
  '/boards?project=CP',
  '/backlog?project=CP',
  '/sprints?project=CP',
  '/calendar',
  '/team',
  '/notifications',
  '/activity',
  '/reports',
  '/trash',
  '/time',
  '/settings',
  '/settings?section=notifications',
  '/settings?section=workflow',
  '/settings?section=issues',
  '/settings?section=data',
  '/storage',
  '/backups',
];

for (const colorScheme of ['light', 'dark'] as const)
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    test('has no detectable accessibility problems', async ({ page }) => {
      test.setTimeout(120_000);
      await signIn(page, OWNER);
      const problems: string[] = [];
      const scan = async (name: string) => {
        const { violations } = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          // The initials in an avatar stand in for a picture. They are not a label that someone would say.
          .disableRules(['label-content-name-mismatch'])
          .analyze();
        for (const v of violations)
          problems.push(
            `${name} ${v.id}: ${v.nodes
              .slice(0, 3)
              .map((n) => n.html.slice(0, 160))
              .join(' | ')}`,
          );
      };
      for (const path of PAGES) {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        await scan(path);
      }
      await page.goto('/projects/CP?tab=issues&group=epic');
      await page.getByRole('checkbox', { name: 'Select all issues shown' }).click();
      await expect(page.getByRole('region', { name: 'Selected issues' })).toBeVisible();
      await scan('selected issues');
      await page.goto('/my-issues?issue=CP-001');
      await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toBeVisible();
      await scan('issue panel');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.keyboard.press('c');
      await expect(page.getByRole('dialog').getByLabel('Title')).toBeVisible();
      await page.getByRole('combobox', { name: 'Priority' }).click();
      await expect(page.getByRole('option').first()).toBeVisible();
      await scan('new issue');
      expect(problems).toEqual([]);
    });
  });

test('nothing is wider than a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await signIn(page, OWNER);
  const wide: string[] = [];
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const overflow = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      return Math.max(main.scrollWidth - main.clientWidth, document.documentElement.scrollWidth - innerWidth);
    });
    if (overflow > 0) wide.push(`${path} by ${overflow}px`);
  }
  expect(wide).toEqual([]);
});

test('a small laptop shows one scrollbar at most', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 570 });
  await signIn(page, OWNER);
  const crowded: string[] = [];
  for (const path of PAGES) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
    const bars = await page.evaluate(() => {
      const found: string[] = [];
      for (const el of document.querySelectorAll('html, body *')) {
        const style = getComputedStyle(el);
        const scrolls = (overflow: string) => el === document.documentElement || /auto|scroll/.test(overflow);
        if (style.scrollbarWidth === 'none') continue;
        if (scrolls(style.overflowY) && el.scrollHeight > el.clientHeight + 1)
          found.push(`${el.tagName} down`);
        if (scrolls(style.overflowX) && el.scrollWidth > el.clientWidth + 1)
          found.push(`${el.tagName} sideways`);
      }
      return found;
    });
    if (bars.length > 1) crowded.push(`${path}: ${bars.join(', ')}`);
  }
  expect(crowded).toEqual([]);
});

test('signing out ends the session', async ({ page }) => {
  await signIn(page, OWNER);
  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/projects');
  await expect(page).toHaveURL(/\/login/);
});
