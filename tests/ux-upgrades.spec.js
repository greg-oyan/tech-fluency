const { expect, test } = require('@playwright/test');
const modules = require('../content/modules.json');

const view = page => page.locator('#content');
const heading = page => view(page).getByRole('heading', { level: 1 });
const menu = page => page.getByRole('button', { name: 'Menu', exact: true });
const sidebarButton = (page, name) => page.getByRole('complementary').getByRole('button', { name, exact: true });
async function openSidebarControl(page, name) {
  const trigger = page.locator('#hamburger');
  if (await trigger.isVisible() && await trigger.getAttribute('aria-expanded') === 'false') await trigger.click();
  await sidebarButton(page, name).click();
}
const home = page => openSidebarControl(page, 'Course Map');
const resume = page => view(page).getByRole('button', { name: /Resume where you left off/ });
const [firstModule] = modules;
const [firstQuestion, secondQuestion] = firstModule.quiz.questions;

for (const [name, width, hasTouch, showHints] of [
  ['desktop at the breakpoint', 768, false, true],
  ['wide touch device', 1440, true, false],
  ['narrow viewport with a mouse', 767, false, false],
  ['touch phone', 390, true, false],
]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch });

    test('course controls are compact and keyboard hints match the device', async ({ page }) => {
      await page.goto('/');
      await expect(heading(page)).toBeVisible();
      const searchButton = sidebarButton(page, 'Search');
      const search = page.getByRole('dialog', { name: 'Search the course' });
      const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });

      if (width < 768) {
        await expect(page.getByRole('banner').getByRole('button')).toHaveCount(1);
        await expect(page.getByRole('banner').getByRole('button', { name: 'Menu' })).toBeVisible();
        await expect(searchButton).toBeHidden();
        await menu(page).click();
      }
      await expect(page.getByRole('button', { name: 'Search', exact: true })).toHaveCount(1);
      await expect(searchButton).toBeVisible();
      if (showHints) {
        await expect(searchButton).toHaveAttribute('title', /Ctrl\+K|⌘\+K/);
      } else {
        await expect(searchButton).not.toHaveAttribute('title', /.+/);
        await expect(searchButton).not.toHaveAttribute('aria-keyshortcuts', /.+/);
      }
      const footer = page.locator('.sidebar-footer');
      await expect(footer.getByRole('button', { name: 'Reading' })).toBeVisible();
      const shortcutsButton = footer.getByRole('button', { name: 'Shortcuts' });

      await searchButton.click();
      await search.getByRole('searchbox').fill('keyboard shortcuts');
      const searchHint = search.locator('kbd').first();
      if (showHints) await expect(searchHint).toBeVisible();
      else await expect(searchHint).toBeHidden();
      await page.keyboard.press('Escape');

      await shortcutsButton.click();
      const shortcutHelp = shortcuts.locator('.shortcut-list');
      if (showHints) await expect(shortcutHelp).toBeVisible();
      else await expect(shortcutHelp).toBeHidden();
    });
  });
}

test.describe('short landscape viewport', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test('scrolling the sidebar reaches the course footer and progress controls', async ({ page }) => {
    await page.goto('/');
    await expect(heading(page)).toBeVisible();
    const footer = page.locator('.sidebar-footer');
    const reading = footer.getByRole('button', { name: 'Reading' });
    await expect(reading).not.toBeInViewport();
    await page.mouse.move(16, 22);
    await page.mouse.wheel(0, 840);
    for (const name of ['Course Map', 'Reading', 'Shortcuts']) {
      await expect(footer.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    }
    for (const name of ['Export progress', 'Import progress']) {
      await expect(sidebarButton(page, name)).toBeInViewport({ ratio: 1 });
    }
    await reading.tap();
    await expect(page.getByRole('dialog', { name: 'Reading settings' })).toBeVisible();
  });
});

for (const [device, viewport] of Object.entries({
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
})) {
  test.describe(device, () => {
    test.use({ viewport, isMobile: device === 'mobile', hasTouch: device === 'mobile' });

    test('skip link bypasses navigation and reading preferences follow the system and persist overrides', async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
      await page.goto('/');
      await expect(heading(page)).toHaveText('Technical Fluency for Non-Engineers');
      const root = page.locator('html');
      await expect(root).toHaveAttribute('data-theme', 'dark');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('main')).toBeFocused();
      await view(page).getByRole('button', { name: /Start learning/ }).click();
      const lesson = view(page).locator('.lesson-body');
      const standardSize = await lesson.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
      const reading = page.getByRole('dialog', { name: 'Reading settings' });
      await openSidebarControl(page, 'Reading');
      await reading.getByRole('button', { name: 'Light', exact: true }).click();
      await reading.getByRole('button', { name: 'A+ Larger', exact: true }).click();
      await reading.getByRole('button', { name: 'Serif', exact: true }).click();
      await page.keyboard.press('Escape');
      await expect(reading).toBeHidden();
      await expect(root).toHaveAttribute('data-theme', 'light');
      await expect(lesson).toHaveCSS('font-family', 'Georgia, serif');
      expect(await lesson.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThan(standardSize);
      await page.reload();
      await expect(root).toHaveAttribute('data-theme', 'light');
      await expect(lesson).toHaveCSS('font-family', 'Georgia, serif');
      await expect(root).toHaveAttribute('data-reading-size', 'large');
    });

    test('course map records progress and unfinished jumps; history and reload follow the current URL', async ({ page }) => {
      await page.goto('/');
      const initialURL = page.url();
      const map = view(page).getByRole('region', { name: 'Course Map' });
      await expect(map.getByRole('progressbar')).toHaveCount(11);
      await map.getByRole('link', { name: '2. How Software Gets Built' }).click();
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
      await expect(page).toHaveURL(`${initialURL}#lesson/2.1`);
      await page.goBack();
      await expect(map).toBeVisible();
      await expect(page).toHaveURL(initialURL);
      await page.goForward();
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
      await page.reload();
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
      await page.keyboard.press('m');
      await expect(view(page).getByRole('button', { name: 'Completed', exact: true })).toBeVisible();
      await home(page);
      await expect(map.getByRole('progressbar', { name: 'Module 2 progress' })).toHaveAttribute('value', '1');
      await resume(page).click();
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
    });

    test('navigation replaces a stale deep link and preserves the query and hashless history entries', async ({ page }) => {
      await page.goto('/?source=qa#lesson/1.1');
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await page.keyboard.press('j');
      await expect(page).toHaveURL(/\?source=qa#lesson\/1\.2$/);
      await page.reload();
      await expect(heading(page)).toHaveText(firstModule.lessons[1].title);
      await view(page).getByRole('button', { name: 'Open module quiz' }).click();
      await expect(page).toHaveURL(/\?source=qa#quiz\/1$/);
      await page.keyboard.press('k');
      await expect(heading(page)).toHaveText('Scenario Exercise');
      await expect(page).toHaveURL(/\?source=qa#scenario\/1$/);
      await home(page);
      await expect(page).toHaveURL(/\?source=qa$/);
      await page.goBack();
      await expect(heading(page)).toHaveText('Scenario Exercise');
      await page.goForward();
      await expect(heading(page)).toHaveText('Technical Fluency for Non-Engineers');
      await view(page).getByRole('button', { name: 'Placement Check' }).click();
      await expect(page).toHaveURL(/\?source=qa$/);
      await page.reload();
      await expect(heading(page)).toHaveText('Placement Check');
    });

    test('resume finds the previous unfinished visit after completion and reload', async ({ page }) => {
      await page.goto('/#lesson/2.1');
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
      await page.keyboard.press('j');
      await expect(heading(page)).toHaveText(modules[1].lessons[1].title);
      await page.keyboard.press('m');
      await expect(view(page).getByRole('button', { name: 'Completed', exact: true })).toBeVisible();
      await home(page);
      await page.reload();
      await resume(page).click();
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
    });

    test('explicit deep links load and Copy link shares each item, with a manual fallback', async ({ page }) => {
      await page.addInitScript(() => {
        let copied = '';
        Object.defineProperty(navigator, 'clipboard', { value: {
          writeText: async value => { if (value.includes('#quiz/')) throw new Error(); copied = value; },
          readText: async () => copied,
        } });
      });
      await page.goto('/#lesson/1.1');
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await view(page).getByRole('button', { name: 'Copy link' }).click();
      await expect(view(page).getByText('Link copied.')).toBeVisible();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#lesson\/1\.1$/);
      await page.goto('/#quiz/1');
      await expect(heading(page)).toHaveText('Quiz');
      await view(page).getByRole('button', { name: 'Copy link' }).click();
      await expect(view(page).getByRole('textbox', { name: 'Copy this link' })).toHaveValue(/#quiz\/1$/);
      await page.goto('/#lesson/missing');
      await expect(heading(page)).toHaveText('Technical Fluency for Non-Engineers');
    });

    test('navigation in an older tab preserves progress recorded in another tab', async ({ page, context }) => {
      const other = await context.newPage();
      await Promise.all([page.goto('/'), other.goto('/#lesson/1.1')]);
      await expect(heading(page)).toHaveText('Technical Fluency for Non-Engineers');
      await view(other).getByRole('button', { name: 'Mark complete' }).click();
      await view(other).getByRole('button', { name: 'Completed', exact: true }).waitFor();
      const storedProgress = tab => tab.evaluate(() => localStorage.getItem('techFluencyV2Progress'));
      const before = await storedProgress(other);
      expect(JSON.parse(before).lessons['1.1']).toBe(true);
      await view(page).getByRole('link', { name: '2. How Software Gets Built' }).click();
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
      expect(await storedProgress(page)).toBe(before);
      await other.goto('/');
      await resume(other).click();
      await expect(heading(other)).toHaveText(modules[1].lessons[0].title);
    });

    test('a legacy bookmark survives saving placement without visiting another lesson', async ({ page }) => {
      const bookmark = { view: 'lesson', id: modules[1].lessons[0].id };
      await page.addInitScript(lastVisited => {
        if (sessionStorage.getItem('seededLegacyBookmark')) return;
        sessionStorage.setItem('seededLegacyBookmark', 'true');
        localStorage.setItem('techFluencyV2Progress', JSON.stringify({ lessons: {}, quizzes: {}, scenarios: {}, lastVisited }));
      }, bookmark);
      await page.goto('/#placement');
      await expect(heading(page)).toHaveText('Placement Check');
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('techFluencyLastVisited')))).toEqual(bookmark);
      for (const option of await view(page).getByRole('radio', { name: 'Not sure yet' }).all()) await option.check();
      await view(page).getByRole('button', { name: 'See recommended path' }).click();
      await expect(heading(page)).toHaveText('Your recommended path');
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('techFluencyV2Progress')))).not.toHaveProperty('lastVisited');
      await page.reload();
      await home(page);
      await resume(page).click();
      await expect(heading(page)).toHaveText(modules[1].lessons[0].title);
    });

    test('fuzzy search, empty results, shortcut help and lesson shortcuts work with a keyboard', async ({ page }) => {
      await page.goto('/');
      await expect(heading(page)).toBeVisible();
      await page.keyboard.press('Control+k');
      const search = page.getByRole('dialog', { name: 'Search the course' });
      const query = search.getByRole('searchbox');
      await expect(query).toBeFocused();
      await query.fill('zzzzzzzzzzz');
      await expect(search.getByText(/No matches/)).toBeVisible();
      await expect(search.getByRole('listitem')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(search).toBeHidden();
      await page.keyboard.press('/');
      await query.fill('1.1 sftwr stt');
      await page.keyboard.press('ArrowDown');
      await expect(search.getByRole('button', { name: `1.1 ${firstModule.lessons[0].title}` })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await page.keyboard.press('j');
      await expect(heading(page)).toHaveText(firstModule.lessons[1].title);
      await page.keyboard.press('k');
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await page.keyboard.press('?');
      const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      await expect(shortcuts).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(shortcuts).toBeHidden();
    });

    test('sidebar collapse state survives view changes and reload', async ({ page }) => {
      await page.goto('/');
      await expect(heading(page)).toBeVisible();
      const menu = page.getByRole('button', { name: 'Menu', exact: true });
      if (device === 'mobile') await menu.click();
      const module = page.getByRole('button', { name: /^2\. How Software Gets Built/ });
      await module.click();
      await expect(module).toHaveAttribute('aria-expanded', 'false');
      if (device === 'mobile') await page.keyboard.press('Escape');
      await view(page).getByRole('button', { name: /Start learning/ }).click();
      if (device === 'mobile') await menu.click();
      await expect(module).toHaveAttribute('aria-expanded', 'false');
      await page.reload();
      if (device === 'mobile') await menu.click();
      await expect(module).toHaveAttribute('aria-expanded', 'false');
    });

    test('overlays wrap focus both ways and Ctrl+K cannot replace the shortcut sheet', async ({ page }) => {
      await page.goto('/');
      await expect(heading(page)).toBeVisible();
      const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      const trigger = sidebarButton(page, 'Shortcuts');
      await openSidebarControl(page, 'Shortcuts');
      const close = shortcuts.getByRole('button', { name: 'Close' });
      const toggle = shortcuts.getByRole('checkbox', { name: 'Single-key shortcuts' });
      await expect(close).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(toggle).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(close).toBeFocused();
      await page.keyboard.press('Control+k');
      const search = page.getByRole('dialog', { name: 'Search the course' });
      await expect(shortcuts).toBeVisible();
      await expect(search).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await page.keyboard.press('Control+k');
      const searchClose = search.getByRole('button', { name: 'Close' });
      await expect(search.getByRole('searchbox')).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(searchClose).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(search.getByRole('listitem').last().getByRole('button')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(searchClose).toBeFocused();
      await page.keyboard.press('Escape');
      if (device === 'mobile') {
        await page.getByRole('button', { name: 'Menu', exact: true }).click();
        const drawerClose = page.getByRole('button', { name: 'Close menu' });
        await expect(drawerClose).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(page.getByRole('button', { name: 'Import progress' })).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(drawerClose).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
      }
    });

    test('single-key shortcut toggle persists without blocking modified shortcuts or Escape', async ({ page }) => {
      await page.goto('/#lesson/1.1');
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await page.keyboard.press('?');
      const shortcuts = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
      const toggle = shortcuts.getByRole('checkbox', { name: 'Single-key shortcuts' });
      await expect(toggle).toBeChecked();
      await toggle.uncheck();
      await page.keyboard.press('Escape');
      await page.reload();
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      for (const key of ['j', 'k', 'm', '?', '/']) await page.keyboard.press(key);
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await expect(view(page).getByRole('button', { name: 'Mark complete' })).toBeVisible();
      await expect(page.locator('dialog[open]')).toHaveCount(0);
      await page.keyboard.press('Control+k');
      const search = page.getByRole('dialog', { name: 'Search the course' });
      await expect(search.getByRole('searchbox')).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(search).toBeHidden();
      await page.goto('/#quiz/1');
      await expect(heading(page)).toHaveText('Quiz');
      for (const key of ['1', '2', '3', '4']) await page.keyboard.press(key);
      await expect(view(page).locator('[data-answered]')).toHaveCount(0);
      await openSidebarControl(page, 'Shortcuts');
      await expect(toggle).not.toBeChecked();
      await toggle.check();
      await page.keyboard.press('Escape');
      if (device === 'mobile') await page.keyboard.press('Escape');
      await page.keyboard.press('1');
      await expect(view(page).locator('[data-answered]')).toHaveCount(1);
    });

    test('corrupt stored completion values are ignored without losing valid entries', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('techFluencyV2Progress', JSON.stringify({
          lessons: { '1.1': 'false', '1.2': true, '1.3': false },
          quizzes: { 1: {}, 2: true },
          scenarios: { 1: [], 2: true },
        }));
      });
      await page.goto('/');
      const map = view(page).getByRole('region', { name: 'Course Map' });
      await expect(page.getByText('Saved progress could not be loaded.')).toBeVisible();
      await expect(map.getByRole('progressbar', { name: 'Module 1 progress', exact: true })).toHaveAttribute('value', '1');
      await expect(map.getByRole('progressbar', { name: 'Module 2 progress', exact: true })).toHaveAttribute('value', '2');
      await map.getByRole('link', { name: /^1\./ }).click();
      await expect(view(page).getByRole('button', { name: 'Mark complete' })).toBeVisible();
    });

    test('quiz draft and graded feedback persist on reload and clear upon progress replacement', async ({ page }) => {
      await page.goto('/#quiz/1');
      await expect(heading(page)).toHaveText('Quiz');
      const cards = view(page).locator('.quiz-question');
      const input = cards.first().getByRole('textbox');
      const answer = firstQuestion.options[firstQuestion.correct];
      await input.fill(answer);
      await page.reload();
      await expect(input).toHaveValue(answer);
      await input.press('Enter');
      for (const [index, question] of firstModule.quiz.questions.entries()) {
        if (index > 0) await cards.nth(index).getByRole('button', { name: question.options[question.correct], exact: true }).click();
      }
      await page.reload();
      await expect(view(page).locator('[data-answered]')).toHaveCount(firstModule.quiz.questions.length);
      await expect(cards.first().locator('.recall-feedback')).toHaveText('Correct.');
      await expect(view(page).locator('.practice-summary')).toContainText(firstQuestion.q);
      await expect(view(page).getByRole('button', { name: 'Completed', exact: true })).toBeVisible();
      await page.locator('#progress-file').setInputFiles({
        name: 'reset.json', mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), progress: { lessons: {}, quizzes: {}, scenarios: {} } })),
      });
      await expect(view(page).getByRole('button', { name: 'Answer all questions' })).toBeVisible();
      await page.reload();
      await expect(input).toHaveValue('');
      await expect(view(page).locator('[data-answered]')).toHaveCount(0);
    });

    if (device === 'mobile') test('the attribution link has a 44px touch target', async ({ page }) => {
      await page.goto('/');
      const author = page.getByRole('link', { name: 'Greg Oyan' });
      await expect(author).toBeVisible();
      expect((await author.boundingBox()).height).toBeGreaterThanOrEqual(44);
    });

    test('holding quiz and navigation keys acts only on the first keydown', async ({ page }) => {
      await page.goto('/#quiz/1');
      await expect(heading(page)).toHaveText('Quiz');
      await page.keyboard.down('1');
      await page.keyboard.down('1');
      await page.keyboard.up('1');
      const answered = view(page).locator('.quiz-question[data-answered]');
      await expect(answered).toHaveCount(1);
      await page.keyboard.press('1');
      await expect(answered).toHaveCount(2);

      await page.goto('/#lesson/1.1');
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);
      await page.keyboard.down('j');
      await page.keyboard.down('j');
      await page.keyboard.up('j');
      await expect(heading(page)).toHaveText(firstModule.lessons[1].title);
    });

    test('Finish leaves the final quiz for another incomplete item or the completion record', async ({ page }) => {
      const finalModule = modules.at(-1);
      await page.goto(`/#quiz/${finalModule.id}`);
      await view(page).getByRole('button', { name: /Finish/ }).click();
      await expect(heading(page)).toHaveText(firstModule.lessons[0].title);

      const allButFinalQuiz = {
        lessons: Object.fromEntries(modules.flatMap(module => module.lessons.map(lesson => [lesson.id, true]))),
        scenarios: Object.fromEntries(modules.filter(module => module.scenario).map(module => [module.id, true])),
        quizzes: Object.fromEntries(modules.slice(0, -1).filter(module => module.quiz).map(module => [module.id, true])),
      };
      await page.evaluate(progress => localStorage.setItem('techFluencyV2Progress', JSON.stringify(progress)), allButFinalQuiz);
      await page.reload();
      await page.goto(`/#quiz/${finalModule.id}`);
      await expect(heading(page)).toHaveText('Quiz');
      await view(page).getByRole('button', { name: /Finish/ }).click();
      await expect(heading(page)).toHaveText('Completion Record');
      await expect(view(page).getByText('Course in progress', { exact: true })).toBeVisible();
    });

    test('Back and Forward restore a placement retake and recommended navigation', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('techFluencyV2Progress', JSON.stringify({
        lessons: {}, quizzes: {}, scenarios: {},
        placement: { completedAt: Date.now(), recommendedSkipModules: [2] },
      })));
      await page.goto('/#placement');
      await view(page).getByRole('button', { name: 'Retake placement check' }).click();
      await expect(heading(page)).toHaveText('Placement Check');
      await page.goBack();
      await expect(heading(page)).toHaveText('Your recommended path');
      await page.goForward();
      await expect(heading(page)).toHaveText('Placement Check');
      await page.goBack();
      await view(page).getByRole('button', { name: 'Start recommended path' }).click();
      for (let i = 0; i < firstModule.lessons.length + 1; i++) await page.keyboard.press('j');
      await expect(heading(page)).toHaveText('Quiz');
      await page.keyboard.press('j');
      await expect(heading(page)).toHaveText(modules[2].lessons[0].title);
      await page.goBack();
      await expect(heading(page)).toHaveText('Quiz');
      await page.keyboard.press('j');
      await expect(heading(page)).toHaveText(modules[2].lessons[0].title);
    });

    test('search withholds course actions on load failure and recovers after retry', async ({ page }) => {
      await page.route('**/content/modules.json', route => route.abort(), { times: 1 });
      await page.goto('/');
      await expect(view(page).getByRole('heading', { name: 'The course could not be loaded.' })).toBeVisible();
      await openSidebarControl(page, 'Search');
      const search = page.getByRole('dialog', { name: 'Search the course' });
      await expect(search.getByText('Course search is unavailable until the course loads.')).toBeVisible();
      await expect(search.getByRole('listitem')).toHaveCount(0);
      await page.keyboard.press('Escape');
      if (device === 'mobile') await page.keyboard.press('Escape');
      await view(page).getByRole('button', { name: 'Retry', exact: true }).click();
      await expect(heading(page)).toHaveText('Technical Fluency for Non-Engineers');
      await openSidebarControl(page, 'Search');
      await search.getByRole('button', { name: 'Review Missed Ideas', exact: true }).click();
      await expect(heading(page)).toHaveText('Review Missed Ideas');
    });

    test('typed recall, summaries and review dates persist across view switches', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-23T10:00:00Z'));
      await page.goto('/#quiz/1');
      await expect(heading(page)).toHaveText('Quiz');
      const [first, second, third] = await view(page).locator('.quiz-question').all();
      const firstInput = first.getByRole('textbox', { name: 'Type your answer (Active Recall)' });
      await first.getByRole('button', { name: 'Check answer' }).click();
      await expect(first.locator('[aria-live="polite"]')).toContainText('Type an answer');
      await firstInput.press('1');
      await expect(first.locator('.quiz-explanation')).toBeHidden();
      await firstInput.fill(firstQuestion.options.find((_, index) => index !== firstQuestion.correct));
      await firstInput.press('Enter');
      await expect(first.locator('[aria-live="polite"]')).toContainText('Compare your answer');
      await first.getByRole('button', { name: 'Review again' }).click();
      await expect(first.locator('[aria-live="polite"]')).toContainText('Due now');

      const secondInput = second.getByRole('textbox', { name: 'Type your answer (Active Recall)' });
      const right = `  ${secondQuestion.options[secondQuestion.correct].toUpperCase().replace(/[\p{P}\s]+/gu, '  ')}!  `;
      await secondInput.fill(right);
      await secondInput.press('Enter');
      await expect(second.locator('[aria-live="polite"]')).toHaveText('Correct.');
      await view(page).getByRole('button', { name: 'Copy link' }).focus();
      await page.keyboard.press(String(firstModule.quiz.questions[2].correct + 1));
      await expect(third.locator('[aria-live="polite"]')).toHaveText('Correct.');

      const summary = view(page).locator('.practice-summary');
      await expect(summary.getByRole('heading', { name: 'End-of-Quiz Summary' })).toBeVisible();
      await expect(summary.getByText(secondQuestion.q, { exact: true })).toBeVisible();
      await expect(summary.getByText('Due now', { exact: true })).toBeVisible();
      await summary.getByRole('button', { name: 'Open review queue' }).click();
      const queue = view(page).locator('.review-schedule');
      const card = view(page).locator('#review-card');
      await expect(queue.getByText('Due now', { exact: true })).toBeVisible();
      const reviewInput = card.getByRole('textbox', { name: 'Type your answer (Active Recall)' });
      await reviewInput.fill(firstQuestion.options[firstQuestion.correct]);
      await reviewInput.press('Enter');
      await expect(card.getByRole('status')).toContainText('Returns tomorrow (Dec 24, 2026, UTC)');
      await expect(queue.getByText('Returns tomorrow (Dec 24, 2026, UTC)', { exact: true })).toBeVisible();

      await home(page);
      await resume(page).click();
      await expect(heading(page)).toHaveText('Quiz');
      await expect(secondInput).toHaveValue(right);
      await expect(second.locator('[aria-live="polite"]')).toHaveText('Correct.');
      await summary.getByRole('button', { name: 'Open review queue' }).click();
      await expect(card.getByRole('status')).toContainText('Returns tomorrow');
      await card.getByRole('button', { name: 'Continue' }).click();
      await expect(view(page).getByRole('heading', { name: 'All caught up for now' })).toBeVisible();
      await page.clock.setFixedTime(new Date('2026-12-24T10:00:00Z'));
      await home(page);
      await view(page).getByRole('button', { name: 'Review Missed Ideas', exact: true }).click();
      await reviewInput.fill(firstQuestion.options[firstQuestion.correct]);
      await reviewInput.press('Enter');
      await expect(card.getByRole('status')).toContainText('Cleared from review queue');
      await expect(queue.getByText('Nothing is scheduled.')).toBeVisible();
      await page.goto('/#lesson/1.1');
      await expect(view(page).getByRole('heading', { name: 'End-of-Lesson Summary' })).toBeVisible();
      await expect(view(page).locator('.practice-summary').getByText('No items to review.')).toBeVisible();
      await expect(view(page).locator('.practice-summary')).not.toContainText(firstQuestion.q);
    });

    test('typed paraphrases and swapped roles require a self-check before affecting progress', async ({ page }) => {
      await page.goto('/#quiz/5');
      const latency = view(page).locator('.quiz-question').filter({ hasText: 'What does latency measure?' });
      const answer = card => card.getByRole('textbox', { name: 'Type your answer (Active Recall)' });
      const feedback = card => card.locator('[aria-live="polite"]');
      await answer(latency).fill('elapsed time for an operation');
      await answer(latency).press('Enter');
      await expect(feedback(latency).getByText('Your answer: elapsed time for an operation', { exact: true })).toBeVisible();
      await expect(feedback(latency).getByText('Course answer: How long an operation takes', { exact: true })).toBeVisible();
      await expect(latency.locator('.quiz-explanation')).toBeHidden();
      const latencyOptions = latency.getByRole('button').and(latency.locator('.quiz-option'));
      for (const option of await latencyOptions.all()) await expect(option).toBeDisabled();
      const firstAvailable = view(page).locator('.quiz-question').first();
      await page.keyboard.press(String(modules[4].quiz.questions[0].correct + 1));
      await expect(feedback(firstAvailable)).toHaveText('Correct.');
      await expect(feedback(latency)).toContainText('Compare your answer');
      await expect(latency.locator('.quiz-explanation')).toBeHidden();
      await home(page);
      await resume(page).click();
      await expect(answer(latency)).toHaveValue('elapsed time for an operation');
      await latency.getByRole('button', { name: 'I got it' }).click();
      await expect(feedback(latency)).toHaveText('Correct.');

      await page.goto('/#quiz/11');
      const order = view(page).locator('.quiz-question').filter({ hasText: 'Save on an order form' });
      await answer(order).fill('The backend sends the change and the frontend validates and stores it');
      await answer(order).press('Enter');
      await expect(feedback(order)).toContainText('Compare your answer');
      await expect(order.locator('.quiz-explanation')).toBeHidden();
      await order.getByRole('button', { name: 'Review again' }).click();
      await expect(feedback(order)).toContainText('Due now');
      await view(page).getByRole('button', { name: 'Open review queue' }).click();
      const review = view(page).locator('#review-card');
      await answer(review).fill('The interface sends the change; the server validates and saves it.');
      await answer(review).press('Enter');
      await expect(feedback(review)).toContainText('Compare your answer');
      for (const option of await review.locator('.quiz-option').all()) await expect(option).toBeDisabled();
      await review.getByRole('button', { name: 'I got it' }).click();
      await expect(feedback(review)).toContainText('Returns tomorrow');
    });
  });
}

test('a first visit is dark, with the lesson list in full view and the tools tucked away', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, colorScheme: 'light', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Export progress' })).toBeHidden();
  const list = await page.locator('#sidebar-nav').boundingBox();
  expect(list.height).toBeGreaterThan(600);
  await page.getByText('Practice tools and settings').click();
  await expect(page.getByRole('button', { name: 'Export progress' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('techFluencyToolsOpen'))).toBe('true');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Export progress' })).toBeVisible();
  await context.close();
});
