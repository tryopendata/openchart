import { expect, type Page, test } from '@playwright/test';
import { settleEntrances } from '../settle';

const story = (name: string) => `/?story=testing--map-region-click--${name}&mode=preview`;

type ClickLog = { __mapClicks?: string[] };

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  await settleEntrances(page);
}

test('a pointer click on a region calls onMarkClick once and hovering stops mutating the DOM (#200)', async ({
  page,
}) => {
  await page.goto(story('two-regions'));
  const host = page.getByTestId('map-region-click');
  const regionA = host.locator('path.oc-map-feature[data-feature-id="A"]');
  const regionB = host.locator('path.oc-map-feature[data-feature-id="B"]');
  await expect(regionA).toBeVisible();
  await settle(page);
  const clicks = () => page.evaluate(() => (window as ClickLog).__mapClicks ?? []);
  const lastRegion = () =>
    host.locator('svg.oc-map').evaluate((svg) => {
      const features = svg.querySelectorAll('.oc-map-feature');
      return features[features.length - 1]?.getAttribute('data-feature-id');
    });

  // Count every node move in the map from before the pointer arrives.
  await host.locator('svg.oc-map').evaluate((svg) => {
    const log = window as Window & { __mapMoves?: number };
    log.__mapMoves = 0;
    new MutationObserver((records) => {
      log.__mapMoves! += records.filter((record) => record.type === 'childList').length;
    }).observe(svg, { childList: true, subtree: true });
  });
  const moves = () => page.evaluate(() => (window as Window & { __mapMoves?: number }).__mapMoves);
  expect(await lastRegion()).toBe('B');

  // Entering A raises it above B, and the observer sees that move.
  const box = (await regionA.boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(centre.x, centre.y);
  await expect(regionA).toHaveClass(/oc-map-feature--hover/);
  expect(await lastRegion()).toBe('A');
  const raised = await moves();
  expect(raised).toBeGreaterThan(0);

  // With the pointer moving and pressing inside A, nothing re-raises it, so
  // the press and release land on A and make a click.
  for (const dx of [1, 2, 3]) await page.mouse.move(centre.x + dx, centre.y);
  expect(await moves(), 'moves while the pointer stays on A').toBe(raised);
  await page.mouse.click(centre.x + 3, centre.y);
  expect(await moves(), 'moves after a click on A').toBe(raised);
  await expect.poll(clicks).toEqual(['A']);
  await expect(regionA).toHaveClass(/oc-map-feature--hover/);

  // The next region gets its own raise and its own click.
  await regionB.click();
  await expect.poll(clicks).toEqual(['A', 'B']);
  expect(await lastRegion()).toBe('B');
});

test('a views-path map ends its entrance on each region’s own fill, never black (#198)', async ({
  page,
}) => {
  await page.goto(story('world-views-entrance'));
  const host = page.getByTestId('map-views-entrance');
  const svg = host.locator('svg.oc-map');
  await expect(svg).toBeVisible();
  const ids = ['840', '124', '076'];

  // The bug lives in the entrance's last keyframe: jump every animation to its
  // end while oc-animate is still on and read what fill-mode `both` holds.
  await expect(svg).toHaveClass(/oc-animate/);
  await expect
    .poll(() => svg.evaluate((el) => el.getAnimations({ subtree: true }).length))
    .toBeGreaterThan(0);
  const endOfEntrance = await svg.evaluate((el, regionIds) => {
    for (const animation of el.getAnimations({ subtree: true })) animation.finish();
    return regionIds.map((id) => {
      const path = el.querySelector(`path.oc-map-feature[data-feature-id="${id}"]`);
      if (!path) throw new Error(`region ${id} is not drawn`);
      return getComputedStyle(path).fill;
    });
  }, ids);
  for (const fill of endOfEntrance) expect(fill).not.toBe('rgb(0, 0, 0)');
  expect(new Set(endOfEntrance).size).toBe(3);

  await settle(page);
  await expect(svg).not.toHaveClass(/oc-animate/);
  const settled = await svg.evaluate(
    (el, regionIds) =>
      regionIds.map((id) => {
        const path = el.querySelector(`path.oc-map-feature[data-feature-id="${id}"]`);
        if (!path) throw new Error(`region ${id} is not drawn`);
        return getComputedStyle(path).fill;
      }),
    ids,
  );
  expect(settled).toEqual(endOfEntrance);
});
