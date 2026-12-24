const { expect, test } = require('@playwright/test');
const baseline = require('./fixtures/lesson-text-baseline.json');

const lessonHeading = page => page.locator('#content h1');

test('an incorrect quiz answer gives feedback and reveals the correct answer', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-module-lessons="1"]').getByRole('button', { name: /Quiz/ }).click();
  const question = page.locator('.quiz-question').first();
  await question.locator('.quiz-option').first().click();
  await expect(question.locator('.quiz-option').first()).toHaveClass(/incorrect/);
  await expect(question.locator('.quiz-option').nth(1)).toHaveClass(/correct/);
  await expect(question.locator('.quiz-explanation')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Answer all questions' })).toBeDisabled();
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('starts the course, expands modules, and navigates with buttons and arrows', async ({ page }) => {
  await expect(lessonHeading(page)).toHaveText('Technical Fluency for Non-Engineers');
  await expect(page.locator('.landing-stats')).toContainText('43 Lessons');
  const module = page.locator('[data-module="1"]');
  const firstLesson = page.getByRole('button', { name: '1.1 Software is state + logic + interface' });
  await module.click();
  await expect(page.locator('[data-module-lessons="1"]')).toHaveClass(/collapsed/);
  await module.click();
  await expect(firstLesson).toBeVisible();

  await page.getByRole('button', { name: /Start learning/ }).click();
  await expect(lessonHeading(page)).toHaveText(baseline['1.1'].title);
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(lessonHeading(page)).toHaveText(baseline['1.2'].title);
  await page.getByRole('button', { name: /Prev/ }).click();
  await expect(lessonHeading(page)).toHaveText(baseline['1.1'].title);
  await page.keyboard.press('ArrowRight');
  await expect(lessonHeading(page)).toHaveText(baseline['1.2'].title);
  await page.keyboard.press('ArrowLeft');
  await expect(lessonHeading(page)).toHaveText(baseline['1.1'].title);
});

test('saves lesson completion across reload and resumes at the first incomplete lesson', async ({ page }) => {
  await page.getByRole('button', { name: /Start learning/ }).click();
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toBeVisible();
  await expect(page.locator('#progress-pct')).toHaveText('2%');

  await page.reload();
  await page.getByRole('button', { name: 'Course Map', exact: true }).click();
  await page.getByRole('button', { name: /Resume where you left off/ }).click();
  await expect(lessonHeading(page)).toHaveText(baseline['1.2'].title);
  await page.getByRole('button', { name: /Prev/ }).click();
  await page.getByRole('button', { name: 'Completed', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mark complete' })).toBeVisible();
  await expect(page.locator('#progress-pct')).toHaveText('0%');
});

test('navigates from a lesson through a scenario and quiz and saves completion', async ({ page }) => {
  await page.getByRole('button', { name: /^1\.4 / }).click();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(lessonHeading(page)).toHaveText('Scenario Exercise');
  await expect(page.getByRole('button', { name: 'Choose an option' })).toBeDisabled();
  await page.locator('.scenario-option').first().click();
  await expect(page.locator('.scenario-explanation')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toBeEnabled();

  await page.getByRole('button', { name: /Next/ }).click();
  await expect(lessonHeading(page)).toHaveText('Quiz');
  await expect(page.getByRole('button', { name: 'Answer all questions' })).toBeDisabled();
  const questions = page.locator('.quiz-question');
  await expect(questions).toHaveCount(8);
  for (const question of await questions.all()) {
    await question.locator('.quiz-option').first().click();
    await expect(question.locator('.quiz-explanation')).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(lessonHeading(page)).toHaveText(baseline['2.1'].title);
  await page.reload();
  await expect(page.locator('[data-module-lessons="1"] .lesson-check.done')).toHaveCount(2);
  await expect(page.locator('#progress-pct')).toHaveText('3%');
});

test('every lesson exactly matches the original rendered text', async ({ page }) => {
  const lessons = page.locator('.lesson-btn').filter({ hasText: /^\s*\d+\.\d+ / });
  expect(Object.keys(baseline)).toHaveLength(43);
  await expect(lessons).toHaveCount(43);
  const seen = new Set();
  for (const lesson of await lessons.all()) {
    const id = /^\d+\.\d+/.exec(await lesson.locator('.lesson-label').innerText())[0];
    expect(seen.has(id)).toBe(false);
    seen.add(id);
    await lesson.click();
    expect({
      moduleLabel: await page.locator('.lesson-module-label').innerText(),
      title: await page.locator('.lesson-title').innerText(),
      bodyText: await page.locator('.lesson-body').innerText(),
    }, `rendered text for lesson ${id}`).toEqual(baseline[id]);
  }
});
