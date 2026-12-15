/** Use the visible controls with a keyboard and inspection without animated intermediates. */
import { expect, test } from '@playwright/test';

for (const width of [360, 840]) {
  test(`keyboard navigation through the sequence at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/?story=charts--chart-sequences&mode=preview');
    const root = page.locator('[data-chart-sequence]');
    const slider = root.getByRole('slider', { name: /time/i });
    await expect(slider).toHaveAttribute('max', '10900');
    const zoom = root.getByRole('button', { name: /zoom/i });
    await zoom.press('Enter');
    await expect(zoom).toBeFocused();
    await expect(slider).toHaveValue('8000');
    await expect(root.getByRole('status').filter({ hasText: /April/ })).toContainText(/42/);
    await expect(root.locator('.oc-mark-line')).toHaveCount(1);
    await expect(root.locator('[data-oc-note-motion]')).toHaveCount(0);
    await slider.press('End');
    await expect(slider).toBeFocused();
    await expect(root.locator('.oc-mark-line')).toHaveCount(3);
    await expect(root.locator('.oc-annotation-dot')).toHaveCount(0);
    await expect(root.getByRole('status').filter({ hasText: /year/ })).toContainText(/year/i);
    expect(await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  });
}
