import { expect, test } from '@playwright/test';
import { settleEntrances, waitForResizeSettled } from '../settle';

const story = '/?story=features--annotation-gestures&mode=preview';
for (const width of [320, 390, 768, 1280])
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${width} ${colorScheme}: first drag, geometry and export`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto(story);
      const host = page.getByTestId('annotation-gesture-host');
      const label = host.locator('.oc-annotation-label');
      await expect(label).toBeVisible();
      await settleEntrances(page);
      // WebKit briefly reports a text box at the origin before its first SVG paint.
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
      });
      await expect
        .poll(() => label.evaluate((el) => el.getBoundingClientRect().right))
        .toBeGreaterThan(100);
      const marker = host.locator('.oc-annotation-dot');
      const anchorBefore = await marker.evaluate((e) => [
        e.getAttribute('cx'),
        e.getAttribute('cy'),
      ]);
      const box = await label.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      });
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 - 35, box.y + box.height / 2 + 25, { steps: 4 });
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const preview = await host
        .locator('.oc-annotation-text')
        .evaluate((group) => ({
          x: Number(group.querySelector('.oc-annotation-label')!.getAttribute('x')),
          y: Number(group.querySelector('.oc-annotation-label')!.getAttribute('y')),
          path: group.querySelector('path.oc-annotation-connector')?.getAttribute('d'),
        }));
      await page.mouse.up();
      await expect(page.getByTestId('edit-count')).toHaveText('1');
      const committed = await host
        .locator('.oc-annotation-text')
        .evaluate((group) => ({
          x: Number(group.querySelector('.oc-annotation-label')!.getAttribute('x')),
          y: Number(group.querySelector('.oc-annotation-label')!.getAttribute('y')),
          path: group.querySelector('path.oc-annotation-connector')?.getAttribute('d'),
        }));
      const previewNumbers = preview.path!.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)!.map(Number);
      const committedNumbers = committed.path!.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g)!.map(Number);
      expect(committedNumbers).toHaveLength(previewNumbers.length);
      committedNumbers.forEach((value, index) =>
        expect(value).toBeCloseTo(previewNumbers[index], 7),
      );
      expect(committed.x).toBeCloseTo(preview.x, 7);
      expect(committed.y).toBeCloseTo(preview.y, 7);
      expect(await marker.evaluate((e) => [e.getAttribute('cx'), e.getAttribute('cy')])).toEqual(
        anchorBefore,
      );
      await host.dispatchEvent('fixture-export');
      const exported = await host.getAttribute('data-export');
      expect(exported).toContain(committed.path!);
      const parity = await host.evaluate((node) => {
        const exported = new DOMParser().parseFromString(node.dataset.export!, 'image/svg+xml');
        return ['.oc-annotation-connector', '.oc-annotation-arrowhead', '.oc-annotation-dot'].every(
          (selector) => {
            const attrs = (el: Element | null) =>
              el && [...el.attributes].map((a) => [a.name, a.value]).sort();
            return (
              JSON.stringify(attrs(node.querySelector(selector))) ===
              JSON.stringify(attrs(exported.querySelector(selector)))
            );
          },
        );
      });
      expect(parity).toBe(true);
      const contained = await label.evaluate((el) => {
        const a = el.getBoundingClientRect();
        const b = el.closest('svg')!.getBoundingClientRect();
        return (
          a.left >= b.left - 1 &&
          a.right <= b.right + 1 &&
          a.top >= b.top - 1 &&
          a.bottom <= b.bottom + 1
        );
      });
      expect(contained).toBe(true);
    });
  }
for (const cancellation of ['Escape', 'pointercancel', 'touchcancel', 'replacement', 'width']) {
  test(`${cancellation} emits nothing`, async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 900 });
    await page.goto(story);
    const host = page.getByTestId('annotation-gesture-host');
    const label = host.locator('.oc-annotation-label');
    await expect(label).toBeVisible();
    await settleEntrances(page);
    // WebKit briefly reports a text box at the origin before its first SVG paint.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    await expect
      .poll(() => label.evaluate((el) => el.getBoundingClientRect().right))
      .toBeGreaterThan(100);
    const box = await label.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    });
    await page.mouse.move(box.x + 5, box.y + 5);
    await page.mouse.down();
    await page.mouse.move(box.x - 25, box.y + 25, { steps: 3 });
    if (cancellation === 'Escape') await page.keyboard.press('Escape');
    else if (cancellation === 'replacement') await host.dispatchEvent('fixture-replace');
    else if (cancellation === 'width') {
      await page.setViewportSize({ width: 700, height: 900 });
      await expect.poll(() => host.locator('svg').getAttribute('viewBox')).not.toContain('768');
      // Release only after every debounced resize render has landed, so the
      // pointerup meets the rebuilt chart rather than a pending re-render.
      await waitForResizeSettled(host);
    } else await page.evaluate((type) => document.dispatchEvent(new Event(type)), cancellation);
    await page.mouse.up();
    await expect(page.getByTestId('edit-count')).toHaveText('0');
  });
}

for (const name of ['Launch', 'Target', 'Pilot', 'Review', 'Halfway']) {
  test(`pin and reset ${name} without moving the dropped label`, async ({ page }) => {
    await page.setViewportSize({ width: 860, height: 800 });
    await page.goto('/?story=features--annotation-label-gestures&mode=preview');
    const host = page.getByTestId('annotation-gesture-host');
    const label = host.locator('.oc-annotation-label').filter({ hasText: name });
    await expect(label).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => label.evaluate((el) => el.getBoundingClientRect().right)).toBeGreaterThan(100);
    const box = async () => label.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { x, y, width, height };
    });
    const before = await box();
    const x = Math.round(before.x + before.width / 2);
    const y = Math.round(before.y + before.height / 2);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 18, y + 35, { steps: 4 });
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const preview = await box();
    expect(preview.x).toBeCloseTo(before.x - 18, 0);
    expect(preview.y).toBeCloseTo(before.y + 35, 0);
    await page.mouse.up();
    await expect(page.getByTestId('edit-count')).toHaveText('1');
    const after = await box();
    expect(Math.abs(after.x - preview.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.y - preview.y)).toBeLessThanOrEqual(1);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByTestId('edit-count')).toHaveText('0');
    await expect.poll(box).toEqual(before);
  });
}

test('the editor follows an explicit dark gallery theme on a light system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/?story=features--annotation-label-gestures&mode=preview&theme=dark');
  const host = page.getByTestId('annotation-gesture-host');
  await expect(host.locator('svg')).toBeVisible();
  await expect(host).toHaveClass(/oc-dark/);
  await expect(host.locator('.oc-annotation-dot')).toHaveAttribute('fill', 'none');
  await host.dispatchEvent('fixture-layout');
  const layout = JSON.parse((await host.getAttribute('data-layout'))!);
  expect(layout.annotations.find((a: {type: string}) => a.type === 'range')).toMatchObject({
    fill: '#fafafa',
    opacity: 0.1,
  });
});

test('dragging the tint pins the matching label while keeping the interval fixed', async ({ page }) => {
  await page.setViewportSize({ width: 860, height: 800 });
  await page.goto('/?story=features--annotation-label-gestures&mode=preview');
  const host = page.getByTestId('annotation-gesture-host');
  const label = host.locator('.oc-annotation-label').filter({ hasText: 'Pilot' });
  const rect = host.locator('.oc-annotations-under rect.oc-annotation-range').first();
  await expect(label).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() => rect.evaluate((el) => el.getBoundingClientRect().width))
    .toBeGreaterThan(100);
  const band = (await rect.boundingBox())!;
  const position = () => label.evaluate((el) => {
    const { x, y } = el.getBoundingClientRect();
    return { x, y };
  });
  const start = await position();
  const x = Math.round(band.x + band.width / 3);
  const y = Math.round(band.y + band.height * 0.78);
  await page.mouse.click(x, y);
  await expect(rect).toHaveAttribute('data-selected', 'true');
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 15, { steps: 4 });
  const dropped = { x: expect.closeTo(start.x + 20, 0), y: expect.closeTo(start.y + 15, 0) };
  await expect.poll(position).toEqual(dropped);
  await page.mouse.up();
  await expect(page.getByTestId('edit-count')).toHaveText('1');
  await expect.poll(position).toEqual(dropped);
  expect(await rect.boundingBox()).toEqual(band);
});
