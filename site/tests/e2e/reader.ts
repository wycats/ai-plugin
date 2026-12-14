import { expect, test as base, type Page } from '@playwright/test';

export { expect };
export const test = base.extend({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.stack ?? error.message));
    page.on('console', message => {
      if (message.type() === 'error' || /hydrat/i.test(message.text())) errors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await use(page);
    expect(errors).toEqual([]);
  },
});

export async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

export async function visit(page: Page, path = '/', width = 1024) {
  await page.setViewportSize({ width, height: 850 });
  await page.goto(path);
  await expect(page.locator('.contents-toggle')).toBeVisible();
  await settle(page);
}

export async function checkLanding(page: Page, id: string) {
  const target = page.locator('#' + id);
  await expect(target).toBeFocused();
  await expect(target).toHaveAttribute('data-arrival', '');
  const clearance = await target.evaluate(el =>
    el.getBoundingClientRect().top - document.querySelector('.reading-tools')!.getBoundingClientRect().bottom);
  expect(clearance).toBeGreaterThanOrEqual(0);
  await page.locator('.paper-choice').focus();
  await expect(target).not.toHaveAttribute('data-arrival');
}
