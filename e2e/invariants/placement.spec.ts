import { expect, test } from '@playwright/test';

const fixture = '/?story=testing--selection-and-placement--selection-and-placement&mode=preview';

test('places one range with a preview matching its dragged span', async ({ page, isMobile }) => {
  await page.goto(fixture);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Range', exact: true }).click();
  const surface = page.locator('.oc-placement-surface');
  await expect(surface).toBeFocused();
  const box = await surface.boundingBox();
  if (!box) throw new Error('Missing placement surface');
  const from = { x: box.x + box.width * .2, y: box.y + box.height * .5 };
  const to = { x: box.x + box.width * .7, y: from.y + 5 };
  if (isMobile) {
    await surface.evaluate((element, points) => {
      const touch = new Touch({ identifier: 1, target: element, clientX: points.from.x, clientY: points.from.y });
      element.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [touch], changedTouches: [touch] }));
      const moved = new Touch({ identifier: 1, target: element, clientX: points.to.x, clientY: points.to.y });
      element.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [moved], changedTouches: [moved] }));
    }, { from, to });
  } else {
    await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y);
  }
  const preview = page.locator('.oc-placement-preview');
  await expect(preview).toBeVisible();
  const previewBox = await preview.boundingBox();
  if (!previewBox) throw new Error('Missing placement preview');
  expect(Math.abs(previewBox.x - from.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(previewBox.width - (to.x - from.x))).toBeLessThanOrEqual(1);
  expect(Math.abs(previewBox.y - box.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(previewBox.height - box.height)).toBeLessThanOrEqual(1);
  if (isMobile) {
    await surface.evaluate((element, point) => {
      const touch = new Touch({ identifier: 1, target: element, clientX: point.x, clientY: point.y });
      element.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [touch] }));
    }, to);
  } else await page.mouse.up();
  const input = page.locator('textarea');
  await expect(input).toBeFocused(); await input.fill('Recession'); await input.press('Enter');
  const log = page.locator('pre');
  await expect(log).toContainText('Recession');
  const entries = (await log.textContent())!.split('\n').map((line) => JSON.parse(line));
  const edits = entries.filter((entry) => entry.ops);
  expect(edits).toHaveLength(1);
  expect(edits[0].ops).toEqual([{ op: 'add', path: '/annotations/-', value: { type: 'range', x1: expect.stringMatching(/^2024-/), x2: expect.stringMatching(/^2024-/), label: 'Recession' } }]);
  expect(edits[0].ops[0].value.x1 < edits[0].ops[0].value.x2).toBe(true);
  await expect(surface).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Range', exact: true })).toHaveAttribute('aria-pressed', 'false');
});

test('a tap places exactly one text annotation', async ({ page, isMobile }) => {
  await page.goto(fixture);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  const surface = page.locator('.oc-placement-surface');
  if (isMobile) await surface.tap(); else await surface.click();
  const input = page.locator('textarea');
  await expect(input).toBeFocused(); await input.fill('Peak'); await input.press('Enter');
  const log = page.locator('pre'); await expect(log).toContainText('Peak');
  const edits = (await log.textContent())!.split('\n').map((line) => JSON.parse(line)).filter((entry) => entry.ops);
  expect(edits).toHaveLength(1);
  expect(edits[0].ops).toEqual([{ op: 'add', path: '/annotations/-', value: { type: 'text', x: expect.stringMatching(/^2024-/), y: expect.any(Number), text: 'Peak' } }]);
  await expect(surface).toHaveCount(0);
});
