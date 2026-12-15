/** Exercise the gallery's keyboard playback controls on the public timeline. */
import { expect, test } from '@playwright/test';

test('Replay starts over and Pause holds the spring band until Play resumes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.install({ time: new Date('2024-04-01T12:00:00Z') });
  await page.goto('/?story=charts--chart-sequences&mode=preview');
  const gallery = page.getByRole('region', { name: 'Monthly rates by region' });
  const slider = gallery.getByRole('slider');
  const status = gallery.getByRole('status');
  const button = (name: string) => gallery.getByRole('button', { name, exact: true });

  await button('Only North').press('Enter');
  await expect(slider).toHaveValue('5800');
  await expect(status).toHaveText('North only. The vertical scale now runs from 41.2 to 58.8.');

  await page.clock.pauseAt(new Date('2024-04-01T12:01:00Z'));
  await button('Replay').press('Enter');
  await expect(slider).toHaveValue('0');
  await expect(status).toHaveText('All three regions, January to December 2024.');
  // Playback starts on the first animation frame after a command.
  await page.clock.fastForward(16);
  await page.clock.fastForward(4000);
  await button('Pause').press('Space');
  await expect(slider).toHaveValue('4000');
  await page.clock.fastForward(3000);
  await expect(button('Pause')).toBeFocused();
  await expect(slider).toHaveValue('4000');
  await expect(status).toHaveText('The shaded band marks March through June.');
  await expect(gallery.getByText('Spring', { exact: true })).toBeVisible();

  await button('Play').press('Enter');
  await page.clock.fastForward(16);
  await page.clock.fastForward(4500);
  await expect(slider).toHaveValue('8500');
  await expect(status).toHaveText('March to June. North reached its low of 42 in April.');
  await expect(gallery.getByText('April low', { exact: true })).toBeVisible();
});
