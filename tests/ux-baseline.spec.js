const { expect, test } = require('@playwright/test');
const [firstModule] = require('../content/modules.json');

const main = page => page.getByRole('main');
const studyTools = page => page.getByRole('navigation', { name: 'Study tools' });
const start = page => main(page).getByRole('button', { name: /Start learning/ });

async function openSidebar(page) {
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  if (await menu.isVisible()) await menu.click();
}

for (const [device, viewport] of Object.entries({
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
})) {
  test.describe(device, () => {
    test.use({ viewport, isMobile: device === 'mobile', hasTouch: device === 'mobile' });

    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await expect(start(page)).toBeVisible();
    });

    test('home shows the course overview and a start action', async ({ page }) => {
      await expect(main(page).getByRole('heading', { level: 1 })).toHaveText('Technical Fluency for Non-Engineers');
      await expect(main(page).getByText('11 Modules', { exact: true })).toBeVisible();
      await expect(main(page).getByText('43 Lessons', { exact: true })).toBeVisible();
      await expect(start(page)).toBeEnabled();
      await openSidebar(page);
      const modules = page.getByRole('navigation', { name: 'Course modules' });
      await expect(modules.getByRole('button', { name: /^1\. What Software Actually Is/ })).toBeVisible();
    });

    test('starting a lesson shows its content and marking it complete updates saved progress', async ({ page }) => {
      const progress = page.locator(device === 'mobile' ? '#topbar-progress' : '#progress-pct');
      await expect(progress).toHaveText('0%');
      await start(page).click();
      const content = main(page);
      await expect(content.getByRole('heading', { level: 1 })).toHaveText(firstModule.lessons[0].title);
      await expect(content.getByText(/^Every piece of software does three things:/)).toBeVisible();
      await content.getByRole('button', { name: 'Mark complete', exact: true }).click();
      await expect(content.getByRole('button', { name: 'Completed', exact: true })).toBeVisible();
      await expect(progress).toHaveText('2%');
      await page.reload();
      await expect(progress).toHaveText('2%');
      await openSidebar(page);
      await page.getByRole('button', { name: 'Course Map', exact: true }).click();
      await content.getByRole('button', { name: /Resume where you left off/ }).click();
      await expect(content.getByRole('heading', { level: 1 })).toHaveText(firstModule.lessons[1].title);
    });

    test('quiz answers give immediate explanations and only the missed item is due for review', async ({ page }) => {
      await openSidebar(page);
      await page.locator('[data-module-lessons="1"]').getByRole('button', { name: /Quiz/ }).click();
      const content = main(page);
      await expect(content.getByRole('heading', { level: 1, name: 'Quiz', exact: true })).toBeVisible();

      const [missed, correct] = firstModule.quiz.questions;
      const wrongOption = missed.options.find((_, index) => index !== missed.correct);
      for (const [question, response] of [[missed, wrongOption], [correct, correct.options[correct.correct]]]) {
        const explanation = content.getByText(question.explanation, { exact: true });
        await expect(explanation).toBeHidden();
        await content.getByRole('button', { name: response, exact: true }).click();
        await expect(explanation).toBeVisible();
      }

      await openSidebar(page);
      await studyTools(page).getByRole('button', { name: /^Review Missed Ideas 1 due$/ }).click();
      await expect(content.getByRole('heading', { level: 1, name: 'Review Missed Ideas' })).toBeVisible();
      await expect(content.getByText('1 due', { exact: true })).toBeVisible();
      await expect(content.getByRole('heading', { name: missed.q, exact: true })).toBeVisible();
    });

    test('the review queue explains its empty state before any misses', async ({ page }) => {
      const content = main(page);
      await content.getByRole('button', { name: 'Review Missed Ideas', exact: true }).click();
      await expect(content.getByRole('heading', { name: 'No missed ideas to review' })).toBeVisible();
      await expect(content.getByText('0 due', { exact: true })).toBeVisible();
    });

    for (const [label, heading, marker] of [
      ['Project Simulation', 'Day 1: The pilot brief', '0 / 10 days completed'],
      ['Real Artifacts', 'Real Artifacts', 'Illustrative Sample Artifact'],
      ['Team Edition', 'Team Edition', 'No cohort loaded. Import learner backups or preview sample data.'],
      ['Completion Record', 'Completion Record', 'No modules completed yet.'],
    ]) {
      test(`${label} renders its initial view`, async ({ page }) => {
        const pageErrors = [];
        page.on('pageerror', error => pageErrors.push(error.message));
        await openSidebar(page);
        await studyTools(page).getByRole('button', { name: label, exact: true }).click();
        const content = main(page);
        await expect(content.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
        await expect(content.getByText(marker, { exact: true })).toBeVisible();
        if (label === 'Completion Record') {
          const certificationText = content.getByText(/\b(?:certification|certified|certificate|credential|accredited)\b/i);
          await expect(certificationText).toHaveText('Self-paced practice record, not a certification. This snapshot reflects the practice recorded in this browser.');
        }
        expect(pageErrors).toEqual([]);
      });
    }
  });
}
