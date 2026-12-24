const { expect, test } = require('@playwright/test');

test('offline status appears on disconnect and clears on reconnect', async ({ page, context }) => {
  await page.goto('/');
  const status = page.getByRole('status');
  await expect(status).toBeEmpty();
  await page.getByRole('button', { name: /Start learning/ }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Software is state + logic + interface');
  await page.getByRole('button', { name: /Next/ }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Frontend vs backend');
  await context.setOffline(true);
  await expect(status).toHaveText('Offline');
  await page.getByRole('button', { name: /Prev/ }).click();
  await expect(page.locator('.lesson-title')).toHaveText('Software is state + logic + interface');
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await expect(page.locator('#progress-pct')).toHaveText('2%');
  await context.setOffline(false);
  await expect(status).toBeEmpty();
});

test('still tracks progress in memory when localStorage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('Storage is unavailable', 'SecurityError'); },
    });
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Saved progress could not be loaded.');
  await page.getByRole('button', { name: /Start learning/ }).click();
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Progress could not be saved on this device.');
  await expect(page.locator('#progress-pct')).toHaveText('2%');
});

test('recovers from invalid saved progress without blocking lessons', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('techFluencyV2Progress', '{"lessons":null}');
  });
  await page.goto('/');
  await expect(page.getByRole('status')).toContainText('Saved progress could not be loaded.');
  await page.getByRole('button', { name: /Start learning/ }).click();
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await expect(page.getByRole('status')).toBeEmpty();
  await expect(page.locator('#progress-pct')).toHaveText('2%');
});
