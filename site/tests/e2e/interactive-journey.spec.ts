import type { Page } from '@playwright/test';
import { checkLanding, expect, settle, test, visit } from './reader.ts';

const evaluating = '#question-result .guide-note h4 a[href*="hypothesis-evaluating"]';
const noteUrl = '/?note=result-understanding#result-understanding';

async function openAtResult(page: Page) {
  await visit(page);
  await page.locator('#passage-13').evaluate(el => {
    const line = document.querySelector('.reading-tools')!.getBoundingClientRect().bottom + 24;
    window.scrollBy(0, el.getBoundingClientRect().top - line + 8);
  });
  await page.locator('.contents-toggle').click();
  await expect(page.locator('#contents .edge-close')).toBeFocused();
  await expect(page.locator('#question-result')).toHaveJSProperty('open', true);
  await expect(page.locator(evaluating)).toHaveAttribute('href', /question=result&from=passage-13$/);
}

test('a second reading remembers the chosen question and the passage', async ({ page }) => {
  await openAtResult(page);
  await page.locator(evaluating).click();
  await expect(page).toHaveURL(/hypothesis-evaluating\?question=result&from=passage-13$/);
  await expect(page.locator('#contents')).toBeHidden();
  const edge = page.locator('.reading-edge-head');
  await expect(edge.locator('.edge-label')).toHaveText('Return to the passage');
  await expect(edge.locator('.cue-chapter')).toHaveText('ii');
  await expect(edge.locator('.cue-excerpt')).toContainText('We might improve');
  await expect(edge.locator('[data-edge-note]')).toBeHidden();
  const beside = page.locator('[data-membership] [data-question="result"] button');
  await expect(beside).toHaveText('Back to this question');
  await beside.click();
  await expect(page.locator('#question-result summary')).toBeFocused();
  await expect(page.locator('[data-origin]')).toBeVisible();
  const other = page.locator('#question-result .also-in button').first();
  const id = await other.getAttribute('data-open-question');
  await other.click();
  await expect(page.locator('#' + id + ' summary')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(beside).toBeFocused();
  await page.locator('article a[title="observational-grounding"]').click();
  await expect(page).toHaveURL(/observational-grounding\?from=passage-13&question=result$/);
  const chosen = page.locator('.beside-chosen');
  await expect(chosen.locator('.beside-label')).toHaveText('From the question');
  await expect(chosen.locator('.beside-role')).toHaveCount(0);
  await expect(chosen.locator('button')).toHaveText('Back to this question');
  await edge.locator('a').click();
  await expect(page).toHaveURL('/?resume=passage-13#passage-13');
  await checkLanding(page, 'passage-13');
});

test('Back recovers the open leaf, scroll, focus and original passage. Reload closes it', async ({ page }) => {
  await openAtResult(page);
  const link = page.locator(evaluating);
  await link.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await link.focus();
  await settle(page);
  const dialog = page.locator('#contents');
  const top = await dialog.evaluate(el => el.scrollTop);
  expect(top).toBeGreaterThan(0);
  await link.press('Enter');
  await expect(page.locator('.reading-edge-head')).toBeVisible();
  await page.goBack();
  await expect(dialog).toBeVisible();
  await expect(page.locator('.contents-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#question-result')).toHaveJSProperty('open', true);
  await expect(link).toBeFocused();
  await expect(link).toHaveAttribute('href', /from=passage-13$/);
  const restoredTop = await dialog.evaluate(el => el.scrollTop);
  expect(Math.abs(restoredTop - top)).toBeLessThanOrEqual(2);
  await page.goForward();
  await expect(dialog).toBeHidden();
  await page.goBack();
  await expect(link).toBeFocused();
  await page.reload();
  await expect(page.locator('.contents-toggle')).toBeVisible();
  await expect(dialog).toBeHidden();
});

for (const method of ['Close', 'Escape', 'outside']) {
  test(method + ' dismisses Contents for this history entry', async ({ page }) => {
    await visit(page);
    const toggle = page.locator('.contents-toggle');
    await toggle.click();
    if (method === 'Close') await page.locator('#contents .edge-close').click();
    else if (method === 'Escape') await page.keyboard.press('Escape');
    else await page.mouse.click(5, 5);
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await page.locator('.edition-note a[href="/trying"]').click();
    await expect(page).toHaveURL('/trying');
    await page.goBack();
    await expect(page.locator('#contents')).toBeHidden();
  });
}

test('part links stay in Contents and chapter jumps own a new entry', async ({ page }) => {
  await openAtResult(page);
  await page.locator('.contents-parts a[href="#contents-index"]').click();
  await expect(page.locator('#contents-index')).toBeFocused();
  await page.locator('.contents-parts a[href="#contents-chapters"]').click();
  await expect(page.locator('#contents-chapters')).toBeFocused();
  const chapter = page.locator('[data-section="working-through-a-change"]');
  await chapter.click();
  await expect(page).toHaveURL('/#working-through-a-change');
  await expect(page.locator('#contents')).toBeHidden();
  await expect(page.locator('#working-through-a-change')).toBeFocused();
  await expect(chapter).toHaveAttribute('aria-current', 'location');
  await page.goBack();
  await expect(chapter).toBeFocused();
  await expect(page.locator('#question-result')).toHaveJSProperty('open', true);
});

test('each door selects its part and gets focus back', async ({ page }) => {
  await visit(page);
  const doors = page.locator('button[data-open-contents]');
  await expect(doors).toHaveCount(3);
  for (const door of await doors.all()) {
    await door.click();
    await expect(page.locator('#' + await door.getAttribute('data-open-contents'))).toBeFocused();
    await page.locator('#contents .edge-close').click();
    await expect(door).toBeFocused();
  }
});

test('paper persists and deferred drawings use the current paper on first sight and later', async ({ page }) => {
  await visit(page, '/', 1600);
  const choice = page.locator('.paper-choice');
  const plate = page.locator('.question-plate image');
  const map = page.locator('#encounter image');
  await expect(choice).toHaveText('Use dark paper');
  for (const image of await page.locator('img.art-light').all()) await expect(image).toBeVisible();
  for (const image of await page.locator('img.art-dark').all()) await expect(image).toBeHidden();
  await choice.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(choice).toHaveText('Use light paper');
  for (const image of await page.locator('img.art-dark').all()) await expect(image).toBeVisible();
  for (const image of await page.locator('img.art-light').all()) await expect(image).toBeHidden();
  for (const link of await page.locator('[data-art-link]').all()) await expect(link).toHaveAttribute('href', /-dark.png$/);
  await page.reload();
  await expect(choice).toHaveText('Use light paper');
  for (const image of await page.locator('img.art-dark').all()) await expect(image).toBeVisible();
  for (const image of await page.locator('img.art-light').all()) await expect(image).toBeHidden();
  await expect(plate).not.toHaveAttribute('href');
  await expect(map).not.toHaveAttribute('href');
  await page.locator('.contents-toggle').click();
  await page.locator('#question-result summary').click();
  await plate.evaluate(el => el.closest('figure')!.scrollIntoView({ block: 'center' }));
  await expect(plate).toHaveAttribute('href', /return-map-dark.png$/);
  await page.keyboard.press('Escape');
  await choice.click();
  await expect(plate).toHaveAttribute('href', /return-map-light.png$/);
  await expect(map).not.toHaveAttribute('href');
  await page.locator('.open-map').click();
  await expect(map).toHaveAttribute('href', /return-map-light.png$/);
  await page.keyboard.press('Escape');
  await choice.click();
  await expect(map).toHaveAttribute('href', /return-map-dark.png$/);
});

test('blocked storage keeps the system choice and allows in-memory changes', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', {
    get() { throw new DOMException('Denied', 'SecurityError'); },
  }));
  await visit(page);
  await expect(page.locator('.paper-choice')).toHaveText('Use light paper');
  await page.locator('.paper-choice').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('resizing preserves the reader’s focus across note layouts', async ({ page }) => {
  await visit(page, '/', 1600);
  const toggle = page.locator('.note-toggle');
  const note = page.locator('.marginal-note');
  const link = note.locator('h2 a');
  await expect(page.locator('body')).toHaveAttribute('data-note-layout', 'margin');
  await expect(toggle).toBeHidden();
  await expect(note).toHaveCSS('position', 'absolute');
  await link.focus();
  await page.setViewportSize({ width: 900, height: 850 });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(link).toBeFocused();
  await toggle.click();
  await expect(note).toBeHidden();
  await toggle.click();
  await expect(note).toBeVisible();
  await toggle.click();
  await page.setViewportSize({ width: 1600, height: 850 });
  await expect(link).toBeFocused();
});

test('direct and linked returns to the inline note', async ({ page }) => {
  await visit(page, noteUrl, 390);
  const toggle = page.locator('.note-toggle');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.note-title a').click();
  const edge = page.locator('.reading-edge-head a');
  await expect(edge.locator('.edge-label')).toHaveText('Return to the note');
  await edge.click();
  await expect(page).toHaveURL(noteUrl);
  await expect(toggle).toBeFocused();
  await expect(page.locator('.marginal-note')).toBeVisible();
});

test('map views reset scroll, scaling changes independently and both exits return focus', async ({ page }) => {
  await visit(page, '/', 1600);
  const opener = page.locator('.open-map');
  await opener.click();
  const svg = page.locator('#encounter .map-focus');
  const scale = page.locator('#map-scale');
  const viewport = page.locator('.map-window');
  await scale.click();
  await expect(scale).toHaveText('Fit the leaf');
  await expect(scale).toHaveAttribute('aria-pressed', 'true');
  await expect(viewport).toHaveClass(/enlarged/);
  for (const whole of [true, false]) {
    await viewport.evaluate(el => el.scrollTo(150, 100));
    await page.locator(whole ? '#whole-map' : '#focused-map').click();
    await expect(page.locator('#whole-map')).toHaveAttribute('aria-pressed', String(whole));
    await expect(page.locator('#focused-map')).toHaveAttribute('aria-pressed', String(!whole));
    await expect(svg).toHaveAttribute('viewBox', whole ? '0 0 1536 1024' : '0 0 1050 680');
    await expect(svg.locator('title')).toContainText(whole ? 'Eight connected stances' : 'Hypothesis Evaluating');
    if (whole) await expect(svg.locator('image')).not.toHaveAttribute('mask');
    else await expect(svg.locator('image')).toHaveAttribute('mask', 'url(#relationship-window)');
    await expect(viewport).toHaveJSProperty('scrollLeft', 0);
    await expect(viewport).toHaveJSProperty('scrollTop', 0);
  }
  await scale.click();
  await expect(scale).toHaveText('Larger lettering');
  await page.setViewportSize({ width: 390, height: 850 });
  await expect(page.locator('body')).toHaveAttribute('data-note-layout', 'inline');
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await opener.click();
  await page.locator('#encounter .edge-close').click();
  await expect(opener).toBeFocused();
});

test('a new excursion clears stale note and question parameters in persistent links', async ({ page }) => {
  await visit(page, '/readings/recon?from=result-understanding&note=result-understanding&question=result');
  const toggle = page.locator('.contents-toggle');
  const trying = page.locator('.contents-edition a').first();
  await toggle.click();
  await expect(trying).toHaveAttribute('href', /from=result-understanding&note=result-understanding&question=result$/);
  await page.locator('.story-link a').click();
  await expect(page).toHaveURL('/');
  await toggle.click();
  await expect(trying).toHaveAttribute('href', /\/trying\?from=passage-\d+$/);
  await page.keyboard.press('Escape');
  await page.locator('.edition-note a').click();
  await expect(page).toHaveURL('/trying');
  await expect(page.locator('.reading-edge-head .edge-label')).toHaveText('Building together');
  await expect(page.locator('.reading-edge-head [data-edge-note]')).toBeVisible();
  await toggle.click();
  await expect(page.locator('[data-origin]')).toBeHidden();
  expect(await trying.evaluate((a: HTMLAnchorElement) => new URL(a.href).search)).toBe('');
});

test('only ordinary cross-page links start a view transition', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visit(page);
  await page.evaluate(() => {
    const start = document.startViewTransition.bind(document);
    document.documentElement.dataset.transitions = '0';
    document.startViewTransition = new Proxy(start, {
      apply(target, receiver, args) {
        const root = document.documentElement;
        root.dataset.transitions = String(Number(root.dataset.transitions) + 1);
        return Reflect.apply(target, receiver, args);
      },
    });
  });
  const root = page.locator('html');
  await page.locator('.contents-toggle').click();
  await page.locator('[data-section="working-through-a-change"]').click();
  await expect(page.locator('#working-through-a-change')).toBeFocused();
  await expect(root).toHaveAttribute('data-transitions', '0');
  await page.locator('.edition-note a').click();
  await expect(page).toHaveURL('/trying');
  await expect(page.locator('article h1')).toHaveText('Trying the plugin');
  await expect(root).toHaveAttribute('data-transitions', '1');
  await page.goBack();
  await expect(page.locator('.edition-note')).toBeVisible();
  await expect(root).toHaveAttribute('data-transitions', '1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.edition-note a').click();
  await expect(page).toHaveURL('/trying');
  await expect(root).toHaveAttribute('data-transitions', '1');
});

test('Back navigation after reading past a resumed passage keeps the reader’s scroll position', async ({ page }) => {
  await visit(page, '/?resume=passage-13#passage-13', 1024);
  await expect(page.locator('#passage-13')).toHaveAttribute('data-arrival', '');
  await page.locator('#passage-17').scrollIntoViewIfNeeded();
  await settle(page);
  const beforeScroll = await page.evaluate(() => window.scrollY);
  await page.locator('#passage-17 a').first().click();
  await expect(page).toHaveURL(/\/readings\/public-design-reasoning\?from=passage-17$/);
  await page.goBack();
  await expect(page).toHaveURL('/?resume=passage-13#passage-13');
  await settle(page);
  await expect(page.locator('#passage-13')).not.toHaveAttribute('data-arrival');
  const afterScroll = await page.evaluate(() => window.scrollY);
  expect(Math.abs(afterScroll - beforeScroll)).toBeLessThanOrEqual(2);
});

test('a same-page chapter jump keeps an explicitly opened inline note open', async ({ page }) => {
  await visit(page, '/', 390);
  const toggle = page.locator('.note-toggle');
  const note = page.locator('.marginal-note');
  await toggle.click();
  await expect(note).toBeVisible();
  await page.locator('.contents-toggle').click();
  await page.locator('[data-section="working-through-a-change"]').click();
  await expect(page).toHaveURL('/#working-through-a-change');
  await expect(note).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

test('the illuminated marginal note title exposes a single fluent accessible name', async ({ page }) => {
  await visit(page, '/', 1600);
  await expect(page.locator('.note-title a')).toHaveAccessibleName('Interpretive Synthesis');
});
