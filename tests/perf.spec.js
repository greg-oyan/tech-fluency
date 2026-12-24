const { expect, test } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test('landing heading becomes readable within 2.5 seconds under mobile throttling', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 1_600_000 / 8,
    uploadThroughput: 750_000 / 8,
  });

  await page.goto('/', { waitUntil: 'commit' });
  const elapsed = await page.evaluate(async () => {
    while (true) {
      const heading = document.querySelector('main h1');
      if (heading && heading.getBoundingClientRect().height > 0 &&
          getComputedStyle(heading.closest('.lesson-content')).opacity === '1') {
        return Math.round(performance.now());
      }
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  });
  console.log(`Mobile landing heading readable: ${elapsed} ms`);
  expect(elapsed).toBeLessThan(2500);
});
