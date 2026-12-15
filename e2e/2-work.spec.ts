import { choose, expect, MEMBER, OWNER, saved, signIn, test } from './helpers';

test('a project gets issues with formatted text that survives a reload', async ({ page }) => {
  await signIn(page, OWNER);
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Customer portal');
  await expect(page.getByLabel(/^Key/)).toHaveValue('CP');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('heading', { name: 'Customer portal' })).toBeVisible();

  await page.getByRole('button', { name: 'New issue' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Download an invoice as PDF');
  const editor = dialog.locator('[contenteditable=true]').first();
  await editor.click();
  await page.keyboard.type('## Why');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Customers ask for **old** invoices.');
  await choose(page, 'Assignee', new RegExp(MEMBER.name));
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(page.getByText('CP-001 created')).toBeVisible();

  await page.goto('/issues/CP-001');
  await expect(page.getByRole('heading', { name: 'Why' })).toBeVisible();
  await expect(page.locator('strong', { hasText: 'old' })).toBeVisible();

  await page.getByRole('button', { name: /Add a comment/ }).click();
  await page.locator('[contenteditable=true]').last().click();
  await page.keyboard.type('Looks good to me');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText('Looks good to me')).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(page.getByText('Looks good to me')).toBeVisible();
});

test('nothing that was typed gets lost when saving fails', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/boards?project=CP');
  const offline = (on: boolean) =>
    on
      ? page.route('**/api/v1/issues**', (route) =>
          route.request().method() === 'POST' ? route.abort() : route.continue(),
        )
      : page.unroute('**/api/v1/issues**');

  await offline(true);
  await page.getByRole('button', { name: 'New issue' }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title').fill('Typed on a train');
  await dialog.locator('[contenteditable=true]').first().click();
  await page.keyboard.type('A long explanation');
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(dialog.getByText(/This issue was not saved/)).toBeVisible();
  await expect(dialog.getByLabel('Title')).toHaveValue('Typed on a train');
  await expect(dialog.getByText('A long explanation')).toBeVisible();
  await offline(false);
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(page.getByText('CP-002 created')).toBeVisible();

  await page.goto('/issues/CP-002');
  await expect(page.getByText('A long explanation')).toBeVisible();
  await offline(true);
  await page.getByRole('button', { name: /Add a comment/ }).click();
  await page.locator('[contenteditable=true]').last().click();
  await page.keyboard.type('Still on the train');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText(/cannot be reached/)).toBeVisible();
  await expect(page.locator('[contenteditable=true]', { hasText: 'Still on the train' })).toBeVisible();
  await offline(false);
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await saved(page);
  await page.reload();
  await expect(page.getByText('Still on the train')).toBeVisible();

  await page.goto('/boards?project=CP');
  await offline(true);
  await page.getByRole('button', { name: 'Add issue' }).first().click();
  await page.getByLabel('Title of the new issue').fill('Quick thought');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Not saved')).toBeVisible();
  await offline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('link', { name: 'Quick thought' })).toBeVisible();
  await expect(page.getByText('Saving…')).toHaveCount(0);
});

test('dragging a card changes the status for everyone', async ({ page, browser }) => {
  await signIn(page, OWNER);
  await page.goto('/boards?project=CP');
  const card = page.getByRole('link', { name: 'Download an invoice as PDF' });
  const from = await card.boundingBox();
  const target = page
    .getByRole('region', { name: /In progress/ })
    .or(page.getByRole('list', { name: /In progress/ }));
  const to = await target.first().boundingBox();
  await page.mouse.move(from!.x + 20, from!.y + 8);
  await page.mouse.down();
  await page.mouse.move(from!.x + 60, from!.y + 20, { steps: 4 });
  await page.mouse.move(to!.x + to!.width / 2, to!.y + 60, { steps: 12 });
  await page.mouse.up();
  await saved(page);
  await page.reload();
  await expect(card).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await signIn(other, MEMBER);
  await other.goto('/issues/CP-001');
  await expect(other.getByRole('combobox', { name: 'Status' })).toContainText('In progress');
  // The person it belongs to was told about it.
  await other.getByRole('button', { name: /^Notifications, \d+ unread/ }).click();
  await expect(other.getByText(`${OWNER.name} assigned CP-001 to you`)).toBeVisible();
  await other.context().close();
});

test('the board shows epics next to the other issues', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/boards?project=CP');
  await page.getByRole('button', { name: 'New issue' }).first().click();
  const dialog = page.getByRole('dialog');
  await choose(page, 'Type', /^Epic/);
  await dialog.getByLabel('Title').fill('Billing');
  await dialog.getByRole('button', { name: 'Create issue' }).click();
  await expect(
    page.getByRole('list', { name: 'Backlog' }).getByRole('link', { name: 'Billing' }),
  ).toBeVisible();
});

test('a card moves to another epic by dragging, and the epic shows its progress', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/boards?project=CP');
  await choose(page, 'Group by', 'Epic');
  const none = page.getByRole('region', { name: 'No epic' });
  const billing = page.getByRole('region', { name: 'Billing' });
  const name = 'Download an invoice as PDF';
  const from = (await none.getByRole('link', { name }).boundingBox())!;
  const to = (await billing.getByRole('list', { name: 'In progress' }).locator('..').boundingBox())!;
  await page.mouse.move(from.x + 20, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y - 10, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + 40, { steps: 12 });
  await page.mouse.up();
  await expect(billing.getByRole('link', { name })).toBeVisible();
  await saved(page);
  await page.reload();
  await expect(billing.getByRole('link', { name })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Billing/ })).toContainText('0 of 1 issue done');

  // Other views name the epic, and the filter narrows the list to it.
  await choose(page, 'Group by', 'Nothing');
  await expect(page.getByRole('link', { name }).getByText('Billing')).toBeVisible();
  await page.goto('/projects/CP');
  await expect(page.getByRole('progressbar', { name: 'Billing done' })).toBeVisible();
  await page.goto('/projects/CP?tab=issues');
  await choose(page, 'Epic', 'Billing');
  await page.keyboard.press('Escape');
  await expect(page.locator('tbody').getByRole('row')).toHaveCount(2);
});

test('a sprint is planned, started and completed', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/backlog?project=CP');
  await page.getByRole('button', { name: 'New sprint' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Create sprint' }).click();
  await expect(page.getByText('Sprint 1').first()).toBeVisible();
  await page.getByRole('checkbox', { name: /CP-001/ }).click();
  await choose(page, 'Sprint of the selected issues', /Sprint 1/);
  await saved(page);
  await page.getByRole('button', { name: 'Start sprint' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start sprint' }).click();
  await expect(page.getByRole('button', { name: 'Complete sprint' })).toBeVisible();
  await page.getByRole('button', { name: 'Complete sprint' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Complete sprint' }).click();
  await expect(page.getByRole('button', { name: 'Complete sprint' })).toHaveCount(0);
  await page.goto('/sprints?project=CP');
  await expect(page.getByRole('cell', { name: 'Completed' })).toBeVisible();
});

test('a deleted issue comes back from the trash', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/projects/CP?tab=issues&issue=CP-001');
  const remove = async () => {
    await page.getByRole('button', { name: 'More actions' }).last().click();
    await page.getByRole('menuitem', { name: /Delete issue/ }).click();
    await page.getByRole('button', { name: 'Delete issue' }).click();
    await expect(page.getByText('CP-001 moved to the trash')).toBeVisible();
  };
  await remove();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('CP-001 restored')).toBeVisible();
  await page.goto('/issues/CP-001');
  await expect(page.getByText('Looks good to me')).toBeVisible();

  await remove();
  await page.goto('/trash');
  await expect(page.getByText('With 1 comment')).toBeVisible();
  await page.getByRole('button', { name: 'Restore CP-001' }).click();
  await expect(page.getByText('The trash is empty')).toBeVisible();
  await page.goto('/issues/CP-001');
  await expect(page.getByText('Looks good to me')).toBeVisible();
});

test('many issues are changed and deleted at once', async ({ page }) => {
  await signIn(page, OWNER);
  await page.goto('/backlog?project=CP');
  await page.getByRole('button', { name: 'Add issue' }).last().click();
  const title = page.getByLabel('Title of the new issue');
  for (const name of ['Bulk one', 'Bulk two', 'Bulk three']) {
    await title.fill(name);
    await title.press('Enter');
  }
  await saved(page);
  await page.goto('/projects/CP?tab=issues&q=bulk&sort=key');
  const rows = page.locator('tbody').getByRole('row');
  await expect(rows).toHaveCount(3);
  const bar = page.getByRole('region', { name: 'Selected issues' });

  // A range with Shift, then everything.
  await rows.nth(0).getByRole('checkbox').click();
  await rows
    .nth(2)
    .getByRole('checkbox')
    .click({ modifiers: ['Shift'] });
  await expect(bar).toContainText('3 issues selected');
  await rows.nth(0).getByRole('checkbox').click();
  await expect(bar).toContainText('2 issues selected');
  await choose(page, 'Priority of the selected issues', 'High');
  await page.getByRole('checkbox', { name: 'Select all issues shown' }).click();
  await choose(page, 'Assignee of the selected issues', new RegExp(MEMBER.name));
  await page.getByRole('combobox', { name: 'Labels of the selected issues' }).click();
  await page.getByLabel('Add new').fill('together');
  await page.getByLabel('Add new').press('Enter');
  await page.keyboard.press('Escape');
  await saved(page);
  await page.reload();
  await expect(rows.getByRole('combobox', { name: /^Priority/ }).filter({ hasText: 'High' })).toHaveCount(2);
  await expect(
    rows.getByRole('combobox', { name: /^Assignee/ }).filter({ hasText: MEMBER.name }),
  ).toHaveCount(3);

  // What the rules forbid is named, the rest goes through.
  await page.goto('/projects/CP?tab=issues&label=together&sort=key');
  await expect(rows).toHaveCount(3);
  await page.goto('/projects/CP?tab=issues');
  await page.getByRole('checkbox', { name: 'Select all issues shown' }).click();
  await choose(page, 'Epic of the selected issues', 'Billing');
  await expect(page.getByText(/An epic cannot be part of an epic/)).toBeVisible();

  await page.goto('/projects/CP?tab=issues&q=bulk&sort=key');
  await page.getByRole('checkbox', { name: 'Select all issues shown' }).click();
  await bar.getByRole('button', { name: 'Delete' }).click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
  await expect(dialog).toContainText('Delete 3 issues?');
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('No issues match these filters')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('3 issues restored')).toBeVisible();
  await expect(rows).toHaveCount(3);
});

test('logged time shows up in the timesheet and in reports', async ({ page }) => {
  await signIn(page, MEMBER);
  await page.getByRole('button', { name: 'Log time' }).click();
  await choose(page, 'Issue', /CP-001/);
  await page.getByLabel('Time spent').fill('1h 30m');
  await page.getByRole('dialog').getByRole('button', { name: 'Log time' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/time');
  await expect(page.getByRole('cell', { name: '1h 30m' }).first()).toBeVisible();
  await page.goto('/reports');
  await expect(page.getByText('1h 30m in total')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  await page.getByRole('menuitem', { name: 'Time entries' }).click();
  expect((await download).suggestedFilename()).toMatch(/^worknest-time-.*\.csv$/);
});

test('search finds an issue by a word from its title', async ({ page }) => {
  await signIn(page, OWNER);
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder(/Search issues/).fill('invoice');
  await page.getByRole('option', { name: /CP-001/ }).click();
  await expect(page.getByRole('heading', { name: 'Download an invoice as PDF' })).toBeVisible();
});
