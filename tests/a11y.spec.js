const { AxeBuilder } = require('@axe-core/playwright');
const { expect, test } = require('@playwright/test');

async function expectNoSevereViolations(page) {
  await expect(page.locator('#content .lesson-content')).toHaveCSS('opacity', '1');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')
    .map(({ id, nodes }) => ({ id, targets: nodes.map(({ target }) => target) }))).toEqual([]);
}

for (const [device, viewport] of Object.entries({
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
})) {
  test.describe(device, () => {
    test.use({ viewport });

    for (const [view, button] of [
      ['landing', null],
      ['lesson', /^1\.1 /],
      ['scenario', /Scenario/],
      ['quiz', /Quiz/],
    ]) {
      test(`${view} has no serious or critical axe failures`, async ({ page }) => {
        await page.goto('/');
        if (button) {
          if (device === 'mobile') await page.getByRole('button', { name: 'Menu', exact: true }).click();
          await page.locator('[data-module-lessons="1"]').getByRole('button', { name: button }).click();
        }
        await expectNoSevereViolations(page);
      });
    }
  });
}

test('desktop module headers and lesson controls work with Tab, Enter, and Space', async ({ page }) => {
  await page.goto('/');
  const header = page.getByRole('button', { name: /1\. What Software Actually Is/i });
  await expect(header).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(header).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: /^1\.1 / })).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /^1\.1 / })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.lesson-title')).toBeFocused();
  await page.keyboard.press('Tab');
  const markComplete = page.getByRole('button', { name: 'Mark complete' });
  await expect(markComplete).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Completed', exact: true })).toBeFocused();
});

test('mobile menu is keyboard accessible and closed sidebar controls are skipped', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const header = page.getByRole('button', { name: /1\. What Software Actually Is/i });
  await expect(page.getByRole('button', { name: /Start learning/ })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(menu).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Close menu' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(header).toBeFocused();
  await expect(page.locator('#hamburger')).toHaveAttribute('aria-expanded', 'true');
  await expectNoSevereViolations(page);
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /Start learning/ })).toBeFocused();
});
