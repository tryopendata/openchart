import { expect, test } from '@playwright/test';
import { settleEntrances } from '../settle';

const stateFields = [
  ['From', 'California'],
  ['To', 'Texas'],
  ['People', '82,481'],
];

const cases = [
  { story: 'state-flows', id: 'California|Texas', fields: stateFields, arrow: true },
  {
    story: 'straight-colored-flows',
    // The reciprocal routes share a stroke. Texas to California is painted last.
    id: 'Texas|California',
    fields: [['From', 'Texas'], ['To', 'California'], ['People', '41,232'], ['Origin', 'Texas']],
    arrow: true,
  },
  {
    story: 'great-circle-routes',
    id: 'New York to London',
    fields: [['Start', '-73.78, 40.64'], ['End', '-0.45, 51.47']],
    arrow: false,
  },
];

for (const { story, id, fields, arrow } of cases) {
  test(`${story}: a pointer can inspect and click the filled flow`, async ({ page }) => {
    await page.goto(`/?story=testing--flow-lines--${story}&mode=preview`);
    const flow = page.locator(`.oc-map-line[data-line-key="${id}"]`);
    await expect(flow).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await settleEntrances(page);

    const hit = flow.locator('.oc-map-line-hit');
    await expect(hit).toHaveCSS('cursor', 'pointer');
    // The bounds' centre can miss a curved stroke or land on a crossing flow.
    const target = await hit.evaluate((path) => {
      if (!(path instanceof SVGPathElement)) throw new Error('The flow hit area is not a path');
      const matrix = path.getScreenCTM();
      if (!matrix) throw new Error('The flow has no screen transform');
      const length = path.getTotalLength();
      for (const fraction of [0.5, 0.45, 0.55, 0.35, 0.65, 0.25, 0.75]) {
        const { x, y } = path.getPointAtLength(length * fraction).matrixTransform(matrix);
        if (document.elementFromPoint(x, y) === path) return { x, y };
      }
      throw new Error('The flow stroke has no hittable sample');
    });
    await page.mouse.move(target.x, target.y);
    await expect(flow).toHaveClass(/oc-map-line--hover/);
    const body = flow.locator('.oc-map-line-path');
    await expect(body).toHaveCSS('fill-opacity', '1');
    await expect(body).toHaveCSS('stroke', 'none');
    expect(await flow.getAttribute('data-arrow')).toBe(arrow ? 'true' : null);
    await expect(flow.locator('.oc-map-line-arrow, linearGradient')).toHaveCount(0);
    const layers = await flow.evaluate((line) => {
      const layer = line.parentElement!;
      const outlines = layer.firstElementChild!;
      const children = [...layer.children].slice(1).map((el) => el.getAttribute('data-line-key'));
      const casings = [...outlines.children].map((el) => el.getAttribute('data-line-key'));
      return { children, casings, className: outlines.getAttribute('class') };
    });
    expect(layers.className).toBe('oc-map-line-casings');
    expect(layers.casings).toEqual(layers.children);
    expect(layers.children.at(-1)).toBe(id);

    const tooltip = page.locator('.oc-tooltip');
    await expect(tooltip).toBeVisible();
    await expect(tooltip.locator('.oc-tooltip-label')).toHaveText(fields.map(([label]) => label));
    await expect(tooltip.locator('.oc-tooltip-value')).toHaveText(fields.map(([, value]) => value));
    await page.mouse.click(target.x, target.y);
    await expect(page.getByTestId('flow-click-payload')).toHaveText(JSON.stringify({ kind: 'line', id }));

    await page.mouse.move(0, 0);
    await expect(tooltip).toBeHidden();
    await expect(body).toHaveCSS('fill-opacity', '0.85');
  });
}
