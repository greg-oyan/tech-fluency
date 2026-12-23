const { expect, test } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');
const { readFile } = require('node:fs/promises');
const simulation = require('../content/simulation.json');
const artifacts = require('../content/artifacts.json');
const view = page => page.locator('#content');

async function openStudy(page, name) {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Study tools' }).getByRole('button', { name, exact: true }).click();
}

async function choose(page, index = 0) {
  await view(page).locator('[data-choice]').nth(index).press('Enter');
  await expect(view(page).getByRole('heading', { name: 'Decision recorded' })).toBeFocused();
  await view(page).locator('#simulation-next').click();
}

async function downloadBackup(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button', { name: 'Export progress' }).click(),
  ]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

async function importBackup(page, data) {
  await page.locator('#progress-file').setInputFiles({
    name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
}

test('the course start, study tools, and progress record remain available from the overview', async ({ page }) => {
  await page.goto('/');
  const content = page.locator('#content');
  const study = page.getByRole('navigation', { name: 'Study tools' });
  await expect(content.getByRole('button', { name: 'Placement Check' })).toBeVisible();
  await expect(content.getByRole('button', { name: 'Review Missed Ideas' })).toBeVisible();
  await content.getByRole('button', { name: /Start learning/ }).click();
  await expect(content.getByRole('heading', { level: 1 })).toHaveText('Software is state + logic + interface');
  await content.getByRole('button', { name: 'Mark complete' }).click();
  await study.getByRole('button', { name: 'Completion Record' }).click();
  await expect(content.getByText('1 / 43')).toBeVisible();
  await expect(content.getByText('not a certification', { exact: false })).toBeVisible();
});

test('all ten simulation days carry decisions across the deadline, estimate, security and demo events', async ({ page }) => {
  await page.goto('/');
  const content = view(page);
  await content.getByRole('button', { name: 'Project Simulation' }).press('Enter');
  await expect(content.getByText('Fictional scenario · Northstar Pantry Co.')).toBeVisible();
  await expect(content.getByText('0 / 10 days completed')).toBeVisible();
  await choose(page, 1);
  await expect(content.getByRole('heading', { name: 'Day 2: Deadline change' })).toBeVisible();
  await expect(content.getByText(/Yesterday’s broad promise/)).toBeVisible();
  await expect(content.locator('.simulation-meter').filter({ hasText: 'Scope' })).toContainText('7 / 10');
  await choose(page);
  await expect(content.getByRole('heading', { name: 'Day 3: Estimate slip' })).toBeVisible();
  await expect(content.getByText(/single agreed workflow/)).toBeVisible();
  await choose(page, 1);
  await expect(content.getByRole('heading', { name: 'Day 4: Security question' })).toBeVisible();
  await choose(page, 1);
  await expect(content.getByText(/opening the real-data pilot is still a separate decision/)).toBeVisible();
  await page.reload();
  await openStudy(page, 'Project Simulation');
  await expect(content.getByRole('heading', { name: 'Day 5: Review the change' })).toBeVisible();
  await choose(page);
  await expect(content.getByText(/rehearsal slot was spent/)).toBeVisible();
  await choose(page);
  await choose(page);
  await expect(content.getByRole('heading', { name: 'Day 8: The demo fails' })).toBeVisible();
  await expect(content.getByText(/returns HTTP 500/)).toBeVisible();
  await expect(content.getByText(/rehearsed, labeled recording/)).toBeVisible();
  await choose(page);
  await choose(page);
  await choose(page);
  await expect(content.getByRole('heading', { name: 'Day 10 retrospective' })).toBeVisible();
  await expect(content.getByText('10 / 10 days completed')).toBeVisible();
  await expect(content.getByText(simulation.days[2].choices[1].outcome)).toBeVisible();
  await expect(content.getByText(simulation.days[2].choices[0].outcome)).toHaveCount(0);
  await expect(content.getByText(simulation.days[9].choices[0].outcome)).toBeVisible();
  const backup = await downloadBackup(page);
  expect(backup.progress.simulation).toEqual([
    'broad-pilot', 'trade-scope', 'hide-slip', 'sample-only', 'verify-boundary', 'prepare-fallback',
    'define-gate', 'own-failure', 'stage-recovery', 'write-handover',
  ]);
  const accept = dialog => dialog.accept();
  page.once('dialog', accept);
  await content.getByRole('button', { name: 'Restart simulation' }).click();
  await expect(content.getByRole('heading', { name: 'Day 1: The pilot brief' })).toBeVisible();
  const invalid = structuredClone(backup);
  invalid.progress.simulation[0] = 'made-up-choice';
  await importBackup(page, invalid);
  await expect(page.locator('#progress-file-status')).toContainText('invalid simulation choice');
  await expect(content.getByText('0 / 10 days completed')).toBeVisible();
  await importBackup(page, backup);
  await expect(content.getByRole('heading', { name: 'Day 10 retrospective' })).toBeVisible();
  await content.getByRole('button', { name: 'View completion record' }).click();
  await expect(content.getByText('Simulation days completed').locator('..')).toContainText('10 / 10');
});

test('the opposite early choices produce different deadline and estimate callouts', async ({ page }) => {
  await page.goto('/');
  await openStudy(page, 'Project Simulation');
  await choose(page);
  await expect(view(page).getByText(/pilot brief gives you an agreed workflow/)).toBeVisible();
  await choose(page, 1);
  await expect(view(page).getByText(/Without a scope tradeoff/)).toBeVisible();
});

test('four labeled artifacts offer keyboard annotations and reviewed status round-trips', async ({ page }) => {
  await page.goto('/');
  const content = view(page);
  await content.getByRole('button', { name: 'Real Artifacts' }).click();
  const chooser = content.getByRole('navigation', { name: 'Choose an artifact' });
  await expect(chooser.getByRole('button')).toHaveCount(4);
  for (const artifact of artifacts) {
    const button = chooser.getByRole('button', { name: artifact.title, exact: true });
    await button.press('Enter');
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(content.getByRole('heading', { name: artifact.title, exact: true })).toBeFocused();
    await expect(content.getByText('Illustrative Sample Artifact')).toBeVisible();
    const note = artifact.notes[0];
    await expect(content.getByText(note.text)).toBeHidden();
    await content.locator('summary').getByText(note.title, { exact: true }).press('Space');
    await expect(content.getByText(note.text)).toBeVisible();
    if (artifact.id === 'pull-request') {
      await expect(content.getByLabel('Pull request diff')).toContainText('staff.canAccessStore');
      await expect(content.getByText('Pending', { exact: true })).toBeVisible();
    } else if (artifact.id === 'architecture') {
      await expect(content.getByRole('img', { name: 'Pickup request architecture' })).toBeVisible();
      await expect(content.locator('svg desc')).toContainText('authentication service');
    } else if (artifact.id === 'error-log') {
      await expect(content.getByLabel('Structured example error log')).toContainText('sample-request-7f42');
    } else {
      await expect(content.getByRole('heading', { name: 'Blocked', exact: true })).toBeVisible();
      await expect(content.getByText('WIP: 2 of 2 slots used')).toBeVisible();
    }
    await content.getByRole('button', { name: 'Mark artifact reviewed' }).click();
    await expect(content.getByRole('button', { name: 'Reviewed', exact: true })).toBeDisabled();
  }
  const backup = await downloadBackup(page);
  expect(backup.progress.artifactsReviewed).toEqual(artifacts.map(item => item.id));
  await page.reload();
  await openStudy(page, 'Real Artifacts');
  await expect(content.getByRole('button', { name: 'Reviewed', exact: true })).toBeDisabled();
  await importBackup(page, { ...backup, progress: { lessons: {}, quizzes: {}, scenarios: {} } });
  await expect(content.getByRole('button', { name: 'Mark artifact reviewed' })).toBeEnabled();
  await importBackup(page, backup);
  await expect(content.getByRole('button', { name: 'Reviewed', exact: true })).toBeDisabled();
  await openStudy(page, 'Completion Record');
  await expect(content.getByText('Sample artifacts reviewed').locator('..')).toContainText('4 / 4');
});

for (const [label, file] of [['Project Simulation', 'simulation'], ['Real Artifacts', 'artifacts']]) {
  test(`${label} can retry after a content-load failure`, async ({ page }) => {
    await page.route(`**/content/${file}.json`, route => route.abort(), { times: 1 });
    await page.goto('/');
    await openStudy(page, label);
    await expect(view(page).getByRole('heading', { name: /Could not load/ })).toBeVisible();
    await view(page).getByRole('button', { name: 'Retry' }).press('Enter');
    await expect(view(page).getByRole('heading', { level: 1 })).toBeVisible();
  });
}

for (const width of [1440, 390]) {
  test(`simulation and artifact views have no serious or critical axe violations at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    async function check() {
      await expect(view(page).locator('.lesson-content')).toHaveCSS('opacity', '1');
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter(item => ['serious', 'critical'].includes(item.impact))
        .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    }
    await openStudy(page, 'Project Simulation');
    await check();
    await choose(page);
    await check();
    await openStudy(page, 'Real Artifacts');
    for (const artifact of artifacts) {
      await view(page).getByRole('button', { name: artifact.title, exact: true }).click();
      await view(page).locator('summary').first().click();
      await check();
    }
  });
}
