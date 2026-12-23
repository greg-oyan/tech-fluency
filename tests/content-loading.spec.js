const { expect, test } = require('@playwright/test');

test('shows loading, failure, and retry states for the course index', async ({ page }) => {
  let firstRequest;
  await page.route('**/content/modules.json', route => { firstRequest = route; }, { times: 1 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Loading course…' })).toBeVisible();
  await expect.poll(() => Boolean(firstRequest)).toBe(true);
  await firstRequest.abort();
  await expect(page.getByRole('heading', { name: 'The course could not be loaded.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Export progress' })).toBeDisabled();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: /Start learning/ })).toBeVisible();
});

test('late lesson responses cannot replace the current lesson', async ({ page }) => {
  let firstRequest;
  await page.route('**/content/lessons/1-1.json', route => { firstRequest = route; });
  await page.goto('/');
  await page.getByRole('button', { name: /Start learning/ }).click();
  await expect(page.getByRole('heading', { name: 'Loading lesson…' })).toBeVisible();
  await expect.poll(() => Boolean(firstRequest)).toBe(true);
  await page.getByRole('button', { name: /^1\.2 / }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Frontend vs backend');
  const response = page.waitForResponse('**/content/lessons/1-1.json');
  await firstRequest.continue();
  await (await response).finished();
  await expect(page.locator('.lesson-title')).toHaveText('Frontend vs backend');
});
