const { expect, test } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');
const { readFile } = require('node:fs/promises');
const [first, second] = require('../content/modules.json');

const view = page => page.locator('#content');
const mockEndpoint = 'https://roleplay.example.invalid/v1/chat/completions';
const mockKey = 'illustrative-playwright-key';
const roleplayName = 'AI Role-Play (Optional)';

async function downloadJSON(page, button) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}

async function openFromLanding(page, name) {
  await page.goto('/');
  await view(page).getByRole('button', { name, exact: true }).click();
}

async function configureMock(page, { highRate = false } = {}) {
  const content = view(page);
  await content.getByRole('checkbox', { name: 'Enable AI Role-Play' }).check();
  await content.getByLabel('API endpoint').fill(mockEndpoint);
  await content.getByLabel('API key', { exact: false }).fill(mockKey);
  if (highRate) {
    await content.getByLabel('Spending cap (USD)').fill('0.01');
    await content.getByLabel('Input USD / million tokens').fill('20');
    await content.getByLabel('Output USD / million tokens').fill('0');
  }
  await content.getByRole('button', { name: 'Save role-play settings' }).click();
  await expect(content.getByText('Role-play settings saved locally.')).toBeVisible();
}

async function sendMessage(page) {
  await view(page).getByLabel('Your message').fill('Which requirement would you verify before the fictional pilot?');
  await view(page).getByRole('button', { name: 'Send role-play message' }).click();
}

test('the project simulation resumes locally without calling an AI provider', async ({ page }) => {
  const external = [];
  page.on('request', request => {
    if (new URL(request.url()).origin !== 'http://127.0.0.1:4173') external.push(request.url());
  });
  await page.goto('/');
  const content = page.locator('#content');
  await content.getByRole('button', { name: 'Project Simulation' }).click();
  await content.locator('[data-choice="narrow-pilot"]').click();
  await content.getByRole('button', { name: 'Continue to Day 2' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Course Map', exact: true }).click();
  await content.getByRole('button', { name: 'Project Simulation' }).click();
  await expect(content.getByRole('heading', { name: 'Day 2: Deadline change' })).toBeVisible();
  await expect(content.getByText(/pilot brief gives you an agreed workflow/)).toBeVisible();
  expect(external).toEqual([]);
});

test('facilitators can preview a sample, import multiple learner backups, and export aggregates only', async ({ page }) => {
  const pageOrigin = 'http://127.0.0.1:4173';
  const external = [];
  page.on('request', request => {
    if (!request.url().startsWith(pageOrigin + '/') || request.method() !== 'GET') external.push(request.url());
  });
  await openFromLanding(page, 'Team Edition');
  const content = view(page);
  await expect(content.getByText(/No cohort loaded/)).toBeVisible();
  await content.getByRole('button', { name: 'Load illustrative sample cohort' }).click();
  await expect(content.getByText('Illustrative Sample Cohort (Sample Data)', { exact: true })).toBeVisible();
  await expect(content.getByText('100% (4/4)')).toBeVisible();
  await expect(content.locator('.lowest-rate')).toContainText(/Putting It All Together/);
  const sample = await downloadJSON(page, content.getByRole('button', { name: /Export Group Summary/ }));
  expect(sample.source).toBe('sample');
  expect(sample.learnerCount).toBe(4);
  expect(sample.mostMissedConcepts[0]).toMatchObject({ moduleId: 6, learners: 4, misses: 10 });
  const guideList = content.locator('#discussion-guides');
  await expect(guideList.locator('details')).toHaveCount(11);
  await guideList.locator('summary').first().press('Space');
  for (const heading of ['Facilitator prompt', 'Group exercise', 'Debrief question']) {
    await expect(guideList.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  const backup = progress => ({ version: 2, exportedAt: new Date().toISOString(), progress });
  const empty = { lessons: {}, quizzes: {}, scenarios: {} };
  const now = Date.now();
  const review = missedCount => ({ missedCount, correctStreak: 0, nextReviewAt: now, lastMissedAt: now });
  const learner = backup({
    lessons: Object.fromEntries(first.lessons.map(lesson => [lesson.id, true])),
    quizzes: { 1: true }, scenarios: { 1: true }, reviewQueue: { '2:0': review(3) },
  });
  const file = (name, data) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  const input = content.getByLabel('Import learner progress files');
  await input.setInputFiles([
    file('local-private-filename-a.json', learner),
    file('local-private-filename-b.json', backup({ ...empty, reviewQueue: { '2:0': review(2) } })),
    file('invalid.json', { invalid: true }),
  ]);
  await expect(content.getByRole('status')).toHaveText('Loaded 2 learner backups. Skipped 1 invalid file.');
  await expect(content.getByText('Illustrative Sample Cohort (Sample Data)', { exact: true })).toHaveCount(0);
  await expect(content.getByText('50% (1/2)')).toBeVisible();
  const report = await downloadJSON(page, content.getByRole('button', { name: /Export Group Summary/ }));
  expect(report).toMatchObject({
    source: 'imported', learnerCount: 2,
    mostMissedConcepts: [{ moduleId: 2, question: second.quiz.questions[0].q, learners: 2, misses: 5 }],
  });
  expect(JSON.stringify(report)).not.toContain('local-private-filename');
  expect(report.moduleCompletion[0]).toMatchObject({ moduleId: 1, completedLearners: 1, completionPercent: 50 });
  const progress = await downloadJSON(page, page.getByRole('button', { name: 'Export progress' }));
  expect(progress.progress).toEqual(empty);
  await input.setInputFiles(file('invalid.json', {}));
  await expect(content.getByRole('status')).toContainText('No valid Tech Fluency progress backups');
  await expect(content.getByText('50% (1/2)')).toBeVisible();
  await content.getByRole('button', { name: 'Clear cohort' }).click();
  await expect(content.getByText(/No cohort loaded/)).toBeVisible();
  expect(external).toEqual([]);
});

test('role-play is opt-in, uses a mock provider, blocks over-cap requests and keeps the key out of backups', async ({ page }) => {
  let requests = 0;
  await page.route(mockEndpoint, async route => {
    requests++;
    const req = route.request();
    expect(req.headers().authorization).toBe('Bearer ' + mockKey);
    expect(req.postDataJSON()).toMatchObject({
      model: 'gpt-4o-mini',
      messages: [{ role: 'system', content: expect.stringContaining('Security Reviewer') },
        { role: 'user', content: expect.stringContaining('fictional pilot') }],
      max_tokens: 180,
    });
    await route.fulfill({ json: { choices: [{ message: { content: '<b>Illustrative reply</b> — Which test demonstrates access is denied?' } }],
      usage: { prompt_tokens: 500, completion_tokens: 20 } } });
  });
  await openFromLanding(page, roleplayName);
  const content = view(page);
  await expect(content.getByText('OFF by default')).toBeVisible();
  await expect(content.getByRole('checkbox')).not.toBeChecked();
  await expect(content.getByRole('button', { name: 'Use the non-AI Project Simulation' })).toBeVisible();
  expect(requests).toBe(0);
  await configureMock(page, { highRate: true });
  await content.getByLabel('Choose a persona').selectOption('reviewer');
  await sendMessage(page);
  await expect(content.getByText('AI-Generated Role-Play', { exact: true })).toBeVisible();
  await expect(content.getByText(/may be inaccurate/)).toBeVisible();
  await expect(content.locator('.roleplay-reply')).toHaveText('<b>Illustrative reply</b> — Which test demonstrates access is denied?');
  await expect(content.locator('.roleplay-reply b')).toHaveCount(0);
  await expect(content.getByText('Estimated spend: $0.010000 of $0.01 USD')).toBeVisible();
  await sendMessage(page);
  await expect(content.getByText(/Spending cap blocks this request/)).toBeVisible();
  await expect(content.getByText('AI-Generated Role-Play', { exact: true })).toBeVisible();
  await expect(content.getByLabel('Choose a persona')).toHaveValue('reviewer');
  expect(requests).toBe(1);
  await page.reload();
  await page.getByRole('button', { name: 'Course Map', exact: true }).click();
  await content.getByRole('button', { name: roleplayName, exact: true }).click();
  await expect(content.getByRole('checkbox')).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('techFluencyRoleplayKey'))).toBe(mockKey);
  const backup = await downloadJSON(page, page.getByRole('button', { name: 'Export progress' }));
  expect(JSON.stringify(backup)).not.toContain(mockKey);
  expect(JSON.stringify(backup)).not.toContain(mockEndpoint);
  await content.getByRole('button', { name: 'Clear Saved Key' }).click();
  expect(await page.evaluate(() => localStorage.getItem('techFluencyRoleplayKey'))).toBeNull();
  await expect(content.getByText(/Save an API key before sending/)).toBeVisible();
  await expect(content.getByRole('button', { name: 'Send role-play message' })).toHaveCount(0);
});

test('role-play keeps a fallback estimate and recovers from a provider error without leaking details', async ({ page }) => {
  let requests = 0;
  await page.route(mockEndpoint, route => {
    requests++;
    return requests === 1 ? route.fulfill({ status: 401, body: 'provider-private-error' }) :
      route.fulfill({ json: { choices: [{ message: { content: 'Which deadline would you renegotiate?' } }] } });
  });
  await openFromLanding(page, roleplayName);
  await configureMock(page);
  await sendMessage(page);
  await expect(view(page).getByText(/No reply could be shown/)).toBeVisible();
  await expect(view(page).getByText('provider-private-error')).toHaveCount(0);
  await expect(view(page).getByText('AI-Generated Role-Play', { exact: true })).toBeHidden();
  const readSpend = () => page.evaluate(() => Number(localStorage.getItem('techFluencyRoleplaySpend')));
  const reserve = await readSpend();
  expect(reserve).toBeGreaterThan(0);
  await sendMessage(page);
  await expect(view(page).getByText('AI-Generated Role-Play', { exact: true })).toBeVisible();
  expect(await readSpend()).toBe(reserve * 2);
  await view(page).getByRole('button', { name: 'Reset estimated spend' }).click();
  await expect(view(page).getByText(/Local estimate reset/)).toBeVisible();
  expect(await readSpend()).toBe(0);
});

for (const width of [1440, 390]) {
  test(`team and role-play views have no serious or critical axe violations at ${width}px`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    await page.route(mockEndpoint, route => route.fulfill({
      json: { choices: [{ message: { content: 'Which test would show the pilot is ready?' } }] },
    }));
    async function check() {
      await expect(view(page).locator('.lesson-content')).toHaveCSS('opacity', '1');
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter(item => ['serious', 'critical'].includes(item.impact))
        .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    }
    await openFromLanding(page, 'Team Edition');
    await view(page).getByRole('button', { name: 'Load illustrative sample cohort' }).click();
    await view(page).locator('.team-guide summary').first().click();
    await check();
    if (width === 390) await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('button', { name: 'Course Map', exact: true }).click();
    await openFromLanding(page, roleplayName);
    await check();
    await configureMock(page);
    await sendMessage(page);
    await expect(view(page).getByText('AI-Generated Role-Play', { exact: true })).toBeVisible();
    await check();
  });
}
