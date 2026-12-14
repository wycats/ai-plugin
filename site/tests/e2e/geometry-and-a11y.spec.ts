import { AxeBuilder } from '@axe-core/playwright';
import { checkLanding, expect, settle, test, visit } from './reader.ts';

const routes = ['/', '/trying', '/style', '/readings/recon'];

test('underlines follow each line and the connector meets the painted initial', async ({ page }) => {
  await visit(page, '/', 1600);
  await expect(page.locator('.underlines path').first()).toBeAttached();
  for (const width of [680, 215]) {
    await page.locator('.passage').evaluate((el, width) => { el.style.maxWidth = width + 'px'; }, width);
    await settle(page);
    const result = await page.locator('.annotated').evaluate(el => {
      const range = document.createRange();
      range.selectNodeContents(el.querySelector('.annotation-anchor')!);
      const lines = [...range.getClientRects()].filter(rect => rect.width);
      const last = lines.at(-1)!;
      const initial = el.querySelector('.initial')!.getBoundingClientRect();
      function endpoints(path: SVGPathElement) {
        const matrix = path.getScreenCTM()!;
        return [0, path.getTotalLength()].flatMap(distance => {
          const p = path.getPointAtLength(distance).matrixTransform(matrix);
          return [p.x, p.y];
        });
      }
      return {
        lines: lines.length,
        expected: [
          ...lines.map(r => [r.left, r.bottom + 3, r.right, r.bottom + 3]),
          [last.right, last.bottom + 3, initial.left + initial.width * .07, initial.top + initial.height * .85],
        ],
        actual: [...el.querySelectorAll<SVGPathElement>('.underlines path, .connector')].map(endpoints),
      };
    });
    if (width === 215) expect(result.lines).toBeGreaterThan(1);
    expect(result.actual).toHaveLength(result.expected.length);
    result.expected.forEach((line, i) => line.forEach((value, j) => {
      expect(Math.abs(result.actual[i][j] - value)).toBeLessThanOrEqual(4);
    }));
  }
});

test('guide threads occupy only the gutter and disappear when space runs out', async ({ page }) => {
  await visit(page, '/', 1600);
  await page.locator('.contents-toggle').click();
  await page.locator('#question-unease summary').click();
  const account = page.locator('#question-unease .guide-account');
  const paths = account.locator('.guide-threads path');
  await settle(page);
  const count = await account.locator('.guide-unit').count();
  expect(count).toBeGreaterThan(0);
  await expect(paths).toHaveCount(count);
  const strokes = await account.evaluate(el => {
    const units = el.querySelectorAll('.guide-unit');
    return [...el.querySelectorAll<SVGPathElement>('path')].filter(p => p.closest('.guide-threads')).map((path, i) => {
      const unit = units[i];
      const left = unit.querySelector('.guide-passage')!.getBoundingClientRect().right;
      const title = unit.querySelector('h4')!.getBoundingClientRect();
      const phrase = [...unit.querySelector('.guide-phrase')!.getClientRects()].filter(r => r.width).at(-1)!;
      const box = path.getBoundingClientRect();
      const matrix = path.getScreenCTM()!;
      const start = path.getPointAtLength(0).matrixTransform(matrix);
      const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(matrix);
      return { left: box.left - left, right: title.left - box.right,
        start: start.y - phrase.bottom, end: end.y - title.top - title.height * .55 };
    });
  });
  for (const stroke of strokes) {
    expect(stroke.left).toBeCloseTo(8, 0);
    expect(stroke.right).toBeCloseTo(8, 0);
    expect(stroke.start).toBeCloseTo(2, 0);
    expect(stroke.end).toBeCloseTo(0, 0);
  }
  await page.addStyleTag({ content: '#question-unease .guide-unit { column-gap: 20px }' });
  await page.setViewportSize({ width: 1500, height: 850 });
  await expect(paths).toHaveCount(0);
  await page.locator('#question-result summary').click();
  await settle(page);
  await expect(page.locator('#question-result .guide-threads path')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 850 });
  await page.locator('#question-express summary').click();
  await settle(page);
  await expect(page.locator('#question-express .guide-threads path')).toHaveCount(0);
});

test('a direct resumption clears the fixed paper band', async ({ page }) => {
  await visit(page, '/?resume=passage-13#passage-13', 390);
  await checkLanding(page, 'passage-13');
});

for (const route of routes) {
  test('page fits the viewport at normal and enlarged sizes on ' + route, async ({ page }) => {
    await visit(page, route);
    for (const width of [390, 1024, 1600]) {
      await page.setViewportSize({ width, height: 850 });
      for (const size of ['', '30px']) {
        await page.evaluate(size => {
          document.documentElement.style.fontSize = size;
          document.body.style.fontSize = size;
        }, size);
        await settle(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, width + 'px at ' + (size || 'default')).toBeLessThanOrEqual(1);
      }
    }
  });
}

for (const theme of ['light', 'dark']) {
  for (const surface of [...routes, '#contents', '#encounter']) {
    test('axe on ' + surface + ' with ' + theme + ' paper', async ({ page }) => {
      await visit(page, surface.startsWith('#') ? '/' : surface, 1600);
      if (theme === 'dark') await page.locator('.paper-choice').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      if (surface === '#contents') {
        await page.locator('.contents-toggle').click();
        await page.locator('#question-result summary').click();
      }
      if (surface === '#encounter') await page.locator('.open-map').click();
      if (surface.startsWith('#')) await expect(page.locator(surface)).toBeVisible();
      await settle(page);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
        .map(v => ({ id: v.id, nodes: v.nodes.map(n => [n.target, n.failureSummary]) }))).toEqual([]);
    });
  }
}
