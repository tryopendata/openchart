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
  await expect(regionA).toBeVisible();
  await settle(page);

  await regionA.click();
  await expect
    .poll(() => page.evaluate(() => (window as ClickLog).__mapClicks ?? []))
    .toEqual(['A']);
  await expect(regionA).toHaveClass(/oc-map-feature--hover/);

  // With the pointer resting on the region, nothing should keep re-raising it.
  const mutations = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let count = 0;
        const observer = new MutationObserver((records) => {
          count += records.length;
        });
        observer.observe(document.body, { childList: true, subtree: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(count);
        }, 500);
      }),
  );
  expect(mutations).toBe(0);
  expect(await page.evaluate(() => (window as ClickLog).__mapClicks)).toEqual(['A']);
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
