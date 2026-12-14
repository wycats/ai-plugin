import { expect, test } from '@playwright/test';
import compat from '../fixtures/legacy-redirects.json' with { type: 'json' };

const routes = ['/', '/trying', '/style', '/readings/recon'];
const query = '?from=passage-4&question=result';

test('legacy addresses keep provenance through permanent redirects', async ({ request }) => {
  expect(compat.redirects).toHaveLength(24);
  for (const { legacyFile, publicUrl } of compat.redirects) {
    const response = await request.get('/' + legacyFile + query, { maxRedirects: 0 });
    expect(response.status(), legacyFile).toBe(308);
    expect(response.headers().location, legacyFile).toBe(publicUrl + query);
  }
});

test('slash and parameter redirects precede rewrites', async ({ request }) => {
  for (const route of routes.slice(1)) {
    const response = await request.get(route + '/' + query, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe(route + query);
  }
  for (const suffix of ['', query]) {
    const response = await request.get('/readings/recon.html' + suffix, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe('/readings/recon' + suffix);
  }
  expect((await request.get('/readings/nonexistent')).status()).toBe(404);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  for (const route of routes) {
    test(route, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('article h1')).toBeVisible();
      await expect(page.locator('article p').first()).toBeVisible();
      await expect(page.locator('.paper-choice, .contents-toggle, [data-contents-door], [data-beside], .note-toggle, .open-map').and(page.locator(':visible'))).toHaveCount(0);
      if (route === '/') {
        const note = page.locator('.marginal-note');
        await expect(note).toBeVisible();
        await expect(note).toHaveCSS('position', 'relative');
      }
      const index = page.locator('noscript .plain-index');
      await expect(index).toBeVisible();
      await expect(index.locator('.index-entry > a')).toHaveCount(21);
      await index.getByRole('link', { name: 'Recon', exact: true }).first().click();
      await expect(page).toHaveURL('/readings/recon');
      await expect(page.locator('article h1')).toHaveText('Recon');
    });
  }
});

for (const route of routes) {
  test('hydrates ' + route, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' || /hydrat/i.test(message.text())) errors.push(message.text());
    });
    await page.goto(route);
    // Kit inserts the live region only after the root component mounts.
    await expect(page.locator('#svelte-announcer')).toBeAttached();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await expect(page.locator('article h1')).toBeVisible();
    await expect(page.locator('body')).toHaveAttribute('data-note-layout', 'inline');
    expect(errors).toEqual([]);
  });
}
