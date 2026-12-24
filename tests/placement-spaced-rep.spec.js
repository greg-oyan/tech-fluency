const { readFile } = require('node:fs/promises');
const { AxeBuilder } = require('@axe-core/playwright');
const { expect, test } = require('@playwright/test');
const modules = require('../content/modules.json');
const placement = require('../content/placement.json');

const view = page => page.locator('#content');
const studyNav = page => page.getByRole('navigation', { name: 'Study tools' });
const quiz = (page, id) => page.locator(`[data-module-lessons="${id}"]`).getByRole('button', { name: /Quiz/ });
const day = 86_400_000;

async function openStudyView(page, name) {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
  await studyNav(page).getByRole('button', { name }).click();
}

async function takePlacement(page, known = []) {
  await expect(view(page).getByText('~10 min · 11 questions')).toBeVisible();
  await expect(page.locator('.placement-question')).toHaveCount(11);
  for (const question of placement) {
    const options = page.locator(`[name="module-${question.moduleId}"]`);
    await options.nth(known.includes(question.moduleId) ? question.correct : question.options.length).check();
  }
  await page.getByRole('button', { name: 'See recommended path' }).click();
}

async function downloadJSON(page, click) {
  const [download] = await Promise.all([page.waitForEvent('download'), click()]);
  return JSON.parse(await readFile(await download.path(), 'utf8'));
}

async function importJSON(page, data) {
  await page.locator('#progress-file').setInputFiles({
    name: 'progress.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(view(page).getByRole('button', { name: 'Placement Check' })).toBeVisible();
});

test('placement guides navigation across skipped modules without locking or completing them', async ({ page }) => {
  await view(page).getByRole('button', { name: 'Placement Check' }).press('Enter');
  await takePlacement(page, [1, 3]);
  await expect(view(page).getByRole('heading', { name: 'Your recommended path' })).toBeFocused();
  await expect(view(page).getByRole('listitem')).toHaveCount(9);
  await expect(page.locator('[data-module="1"]')).toContainText('Suggested skip');
  await expect(page.locator('#progress-pct')).toHaveText('0%');
  await page.getByRole('button', { name: 'Start recommended path' }).click();
  await expect(view(page).getByRole('heading', { level: 1 })).toHaveText(modules[1].lessons[0].title);
  for (let i = 0; i < modules[1].lessons.length + 1; i++) {
    await view(page).getByRole('button', { name: /Next/ }).click();
  }
  await expect(view(page).getByRole('heading', { level: 1 })).toHaveText('Quiz');
  await page.keyboard.press('ArrowRight');
  await expect(view(page).getByRole('heading', { level: 1 })).toHaveText(modules[3].lessons[0].title);
  await page.getByRole('button', { name: /^3\.1 / }).click();
  await expect(view(page).getByRole('heading', { level: 1 })).toHaveText(modules[2].lessons[0].title);
  const backup = await downloadJSON(page, () => page.getByRole('button', { name: 'Export progress' }).click());
  expect(backup.progress.placement.recommendedSkipModules).toEqual([1, 3]);
  await page.reload();
  await openStudyView(page, 'Placement Check');
  await expect(view(page).getByRole('heading', { name: 'Your recommended path' })).toBeVisible();
  await page.getByRole('button', { name: 'Retake placement check' }).click();
  await takePlacement(page, modules.map(module => module.id));
  await expect(view(page).getByText('No modules are suggested', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start recommended path' })).toHaveCount(0);
  await importJSON(page, backup);
  await expect(page.locator('#progress-file-status')).toHaveText('Progress imported.');
  await expect(view(page).getByRole('listitem')).toHaveCount(9);
});

test('placement stays recoverable when its content is unavailable', async ({ page }) => {
  await page.route('**/placement.json', route => route.fulfill({ json: [] }), { times: 1 });
  await openStudyView(page, 'Placement Check');
  await expect(view(page).getByRole('heading', { name: 'The placement check could not be loaded.' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).press('Enter');
  await takePlacement(page);
  await expect(view(page).getByRole('listitem')).toHaveCount(11);
});

test('every module renders at least eight quiz questions', async ({ page }) => {
  for (const module of modules) {
    expect(module.quiz.questions.length).toBeGreaterThanOrEqual(8);
    await quiz(page, module.id).click();
    await expect(page.locator('.quiz-question')).toHaveCount(module.quiz.questions.length);
  }
});

test('recalls missed ideas on separate days, resets misses, and round trips progress', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-23T10:00:00Z'));
  await view(page).getByRole('button', { name: 'Review Missed Ideas' }).click();
  await expect(view(page).getByRole('heading', { name: 'No missed ideas to review' })).toBeVisible();
  await quiz(page, 1).click();
  await page.locator('.quiz-question').first().locator('.quiz-option').first().click();
  await expect(studyNav(page).getByRole('button', { name: 'Review Missed Ideas 1 due' })).toBeVisible();
  const backup = await downloadJSON(page, () => page.getByRole('button', { name: 'Export progress' }).click());
  const firstMiss = Date.parse('2026-12-23T10:00:00Z');
  expect(backup.progress.reviewQueue).toEqual({
    '1:0': { missedCount: 1, correctStreak: 0, nextReviewAt: firstMiss, lastMissedAt: firstMiss },
  });
  const invalid = structuredClone(backup);
  invalid.progress.reviewQueue['1:8'] = invalid.progress.reviewQueue['1:0'];
  await importJSON(page, invalid);
  await expect(page.locator('#progress-file-status')).toContainText('not a valid');
  const clear = structuredClone(backup);
  delete clear.progress.reviewQueue;
  await importJSON(page, clear);
  await expect(studyNav(page).getByRole('button', { name: 'Review Missed Ideas 0 due' })).toBeVisible();
  await importJSON(page, backup);

  const reviewOptions = page.locator('#review-card .quiz-option');
  const feedback = view(page).getByRole('status');
  const correct = modules[0].quiz.questions[0].correct;
  await openStudyView(page, /Review Missed Ideas 1 due/);
  await reviewOptions.nth(correct).click();
  await expect(feedback).toContainText('Review again in one day');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(view(page).getByRole('heading', { name: 'All caught up for now' })).toBeVisible();

  await page.clock.setFixedTime(firstMiss + day);
  await page.reload();
  await openStudyView(page, /Review Missed Ideas 1 due/);
  await reviewOptions.first().click();
  await expect(feedback).toContainText('This idea is still due');
  const retried = await downloadJSON(page, () => page.getByRole('button', { name: 'Export progress' }).click());
  expect(retried.progress.reviewQueue['1:0']).toEqual({
    missedCount: 2, correctStreak: 0, nextReviewAt: firstMiss + day, lastMissedAt: firstMiss + day,
  });
  await page.getByRole('button', { name: 'Try again' }).click();
  await reviewOptions.nth(correct).click();
  await expect(feedback).toContainText('Review again in one day');
  await page.clock.setFixedTime(firstMiss + 2 * day);
  await openStudyView(page, /Review Missed Ideas/);
  await reviewOptions.nth(correct).click();
  await expect(feedback).toContainText('Idea cleared');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(view(page).getByRole('heading', { name: 'No missed ideas to review' })).toBeVisible();
  const final = await downloadJSON(page, () => page.getByRole('button', { name: 'Export progress' }).click());
  expect(final.progress.reviewQueue).toBeUndefined();
  expect(final.progress.reviewsCompleted).toBe(4);
});

test('both AI modules show a dated, keyboard-expandable changelog in lessons and quizzes', async ({ page }) => {
  for (const id of [8, 9]) {
    for (const open of [() => page.getByRole('button', { name: new RegExp('^' + id + '\\.1 ') }).click(),
      () => quiz(page, id).click()]) {
      await open();
      await expect(view(page).getByText('Reviewed Dec 2026')).toBeVisible();
      await expect(view(page).getByText('Lesson text is unchanged.', { exact: false })).toBeHidden();
      await view(page).getByText('What changed').press('Space');
      await expect(view(page).getByText('Lesson text is unchanged.', { exact: false })).toBeVisible();
    }
  }
});

test('completion record distinguishes ongoing practice from a complete course and exports the record', async ({ page }) => {
  await openStudyView(page, 'Completion Record');
  await expect(view(page).getByText('Self-paced practice record, not a certification.', { exact: false })).toBeVisible();
  await expect(view(page).getByText('No modules completed yet.')).toBeVisible();
  await expect(view(page).getByText('Not taken')).toBeVisible();
  const completed = {
    lessons: Object.fromEntries(modules.flatMap(module => module.lessons.map(lesson => [lesson.id, true]))),
    quizzes: Object.fromEntries(modules.map(module => [module.id, true])),
    scenarios: Object.fromEntries(modules.filter(module => module.scenario).map(module => [module.id, true])),
    reviewsCompleted: 2,
    placement: { completedAt: Date.now(), recommendedSkipModules: [] },
  };
  await importJSON(page, { version: 2, exportedAt: new Date().toISOString(), progress: completed });
  await expect(view(page).getByText('Course Complete')).toBeVisible();
  await expect(view(page).getByText('11 / 11')).toBeVisible();
  await expect(view(page).getByText('43 / 43')).toBeVisible();
  await page.evaluate(() => { window.print = () => { window.recordPrinted = true; }; });
  await page.getByRole('button', { name: 'Print / Save Record' }).press('Enter');
  expect(await page.evaluate(() => window.recordPrinted)).toBe(true);
  const record = await downloadJSON(page, () => page.getByRole('button', { name: 'Download Record (JSON)' }).click());
  expect(record).toMatchObject({
    completedModules: modules.map(({ id, title }) => ({ id, title })), lessonsRead: 43, quizzesPassed: 11,
    scenariosCompleted: Object.keys(completed.scenarios).length, reviewsCompleted: 2, placementCheck: 'Completed',
    description: 'Self-paced practice record, not a certification.',
  });
  expect(new Date(record.date).toISOString()).toBe(record.date);
});

for (const width of [1440, 390]) {
  test(`new study views have no serious or critical axe violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    async function check() {
      await expect(view(page).locator('.lesson-content')).toHaveCSS('opacity', '1');
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
        .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
    }
    await openStudyView(page, 'Placement Check');
    await check();
    await takePlacement(page, [1]);
    await check();
    const menu = page.getByRole('button', { name: 'Menu', exact: true });
    if (width === 390) await menu.click();
    await quiz(page, 1).click();
    await page.locator('.quiz-question').first().locator('.quiz-option').first().click();
    await openStudyView(page, /Review Missed Ideas/);
    await check();
    await openStudyView(page, 'Completion Record');
    await check();
    if (width === 390) await menu.click();
    await page.getByRole('button', { name: /^8\.1 / }).click();
    await view(page).getByText('What changed').click();
    await check();
  });
}
