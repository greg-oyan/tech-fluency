const { readFile } = require('node:fs/promises');
const { expect, test } = require('@playwright/test');
const [firstModule] = require('../content/modules.json');

const empty = { lessons: {}, quizzes: {}, scenarios: {} };
const backup = progress => ({ version: 2, exportedAt: new Date().toISOString(), progress });
const status = page => page.locator('#progress-file-status');

function backupFile(contents) {
  return {
    name: 'tech-fluency-progress.json',
    mimeType: 'application/json',
    buffer: Buffer.from(contents),
  };
}

async function markFirstLesson(page) {
  await page.getByRole('button', { name: /Start learning/ }).click();
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await expect(page.locator('#progress-pct')).toHaveText('2%');
}

async function downloadProgress(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export progress' }).press('Enter'),
  ]);
  expect(download.suggestedFilename()).toBe('tech-fluency-progress.json');
  const data = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(data.version).toBe(2);
  expect(new Date(data.exportedAt).toISOString()).toBe(data.exportedAt);
  return data.progress;
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Import progress' })).toBeEnabled();
});

test('exports empty progress and then all completed item types', async ({ page }) => {
  expect(await downloadProgress(page)).toEqual(empty);
  await markFirstLesson(page);
  const moduleItems = page.locator('[data-module-lessons="1"]');
  await moduleItems.getByRole('button', { name: /Scenario/ }).click();
  await page.locator('.scenario-option').first().click();
  await moduleItems.getByRole('button', { name: /Quiz/ }).click();
  for (const question of await page.locator('.quiz-question').all()) {
    await question.locator('.quiz-option').nth(firstModule.quiz.questions[
      Number(await question.getAttribute('data-qi'))].correct).click();
  }
  expect(await downloadProgress(page)).toEqual({
    lessons: { '1.1': true }, quizzes: { 1: true }, scenarios: { 1: true },
  });
  await expect(status(page)).toHaveText('Progress backup downloaded.');
});

test('imports a valid file through the keyboard, replaces progress, and persists after reload', async ({ page }) => {
  await markFirstLesson(page);
  const restored = { lessons: { '1.2': true, '1.3': false }, quizzes: { 1: true }, scenarios: { 1: true } };
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Import progress' }).press('Space'),
  ]);
  await chooser.setFiles(backupFile(JSON.stringify(backup(restored))));
  await expect(status(page)).toHaveText('Progress imported.');
  await expect(page.getByRole('button', { name: 'Mark complete' })).toBeVisible();
  await expect(page.locator('#progress-pct')).toHaveText('5%');

  await page.reload();
  await expect(page.locator('#progress-pct')).toHaveText('5%');
  expect(await downloadProgress(page)).toEqual(restored);

  await page.getByRole('button', { name: 'Course Map', exact: true }).click();
  await page.locator('#progress-file').setInputFiles(backupFile(JSON.stringify(backup(empty))));
  await expect(status(page)).toHaveText('Progress imported.');
  await expect(page.getByRole('button', { name: /Start learning/ })).toBeVisible();
  await expect(page.locator('#progress-pct')).toHaveText('0%');
});

test('does not migrate imported module 9 and 10 progress on reload after corrupt storage', async ({ page }) => {
  const migrationKey = 'techFluencyAgentsV2MigrationDone';
  await page.evaluate(key => {
    localStorage.setItem('techFluencyV2Progress', '{');
    localStorage.removeItem(key);
  }, migrationKey);
  await page.reload();
  await expect(page.getByRole('status')).toHaveText('Saved progress could not be loaded.');
  expect(await page.evaluate(key => localStorage.getItem(key), migrationKey)).toBeNull();

  const restored = {
    lessons: { '9.1': true, '10.1': true }, quizzes: { 9: true, 10: true }, scenarios: { 9: true },
  };
  await page.locator('#progress-file').setInputFiles(backupFile(JSON.stringify(backup(restored))));
  await expect(status(page)).toHaveText('Progress imported.');
  expect(await downloadProgress(page)).toEqual(restored);
  const savedMigrationFlag = await page.evaluate(key => localStorage.getItem(key), migrationKey);

  await page.reload();
  expect(await downloadProgress(page)).toEqual(restored);
  expect(savedMigrationFlag).toBe('1');
});

test('rejects invalid JSON and malformed backups without changing progress', async ({ page }) => {
  await markFirstLesson(page);
  const input = page.locator('#progress-file');
  const invalidFiles = [
    ['{', /Could not read this file as JSON/],
    [JSON.stringify(backup({ ...empty, lessons: { '1.1': 'true' } })), /not a valid Tech Fluency progress backup/],
    [JSON.stringify(backup({ ...empty, quizzes: { 12: true } })), /not a valid Tech Fluency progress backup/],
    [JSON.stringify(backup({ ...empty, scenarios: [] })), /not a valid Tech Fluency progress backup/],
  ];
  for (const [contents, message] of invalidFiles) {
    await input.setInputFiles(backupFile(contents));
    await expect(status(page)).toHaveText(message);
    await expect(page.locator('#progress-pct')).toHaveText('2%');
  }
  await page.reload();
  await expect(page.locator('#progress-pct')).toHaveText('2%');
  expect(await downloadProgress(page)).toEqual({ ...empty, lessons: { '1.1': true } });
});

test('shows a recoverable lesson loading error and caches the retried lesson', async ({ page }) => {
  let requests = 0;
  await page.route('**/content/lessons/1-1.json', route => {
    requests++;
    return requests === 1 ? route.abort() : route.continue();
  });
  await page.getByRole('button', { name: /Start learning/ }).click();
  await expect(page.getByRole('heading', { name: 'The lesson could not be loaded.' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Software is state + logic + interface');
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Frontend vs backend');
  await page.getByRole('button', { name: /Prev/ }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Software is state + logic + interface');
  expect(requests).toBe(2);
});
