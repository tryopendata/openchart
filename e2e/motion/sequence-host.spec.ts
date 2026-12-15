/** Exercise the public mount with live browser measurements, rasterization and preferences. */
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { SequenceSnapshot } from '../../packages/vanilla/src/sequence';

const file = (relative: string) => `/@fs${path.resolve(__dirname, '../..', relative)}`;
const modules = {
  mount: file('packages/vanilla/src/mount.ts'),
  binding: file('packages/vanilla/src/sequence/index.ts'),
  fixture: file('examples/src/data/chart-sequences.ts'),
};
const url = '/?story=testing--chart-sequences--rates&mode=preview';

test('exports detached base and settled destinations without interrupting a paused zoom', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url);
  await page.locator('[data-sequence] svg').first().waitFor();
  const result = await page.evaluate(async ({ mount, binding, fixture }) => {
    const { createChart } = (await import(
      mount
    )) as typeof import('../../packages/vanilla/src/mount');
    const { chartSequence } = (await import(
      binding
    )) as typeof import('../../packages/vanilla/src/sequence');
    const { rates, sequence } = (await import(
      fixture
    )) as typeof import('../../examples/src/data/chart-sequences');
    const host = document.createElement('div');
    host.style.cssText = 'width:640px;height:420px';
    document.body.prepend(host);
    await document.fonts.ready;
    const base = rates();
    const chart = createChart(host, base, {
      sequence: chartSequence({ ...sequence(), start: 'manual' }),
      autoResize: false,
    });
    const player = chart.sequence!;
    const series = (root: ParentNode) =>
      Array.from(root.querySelectorAll('.oc-mark-line'), (g) => g.getAttribute('data-key'));
    const geometry = (root: ParentNode) =>
      Array.from(
        root.querySelectorAll('.oc-mark-line path, .oc-annotation-dot, [data-oc-plot-clip]'),
        (el) => ['x', 'y', 'width', 'height', 'd', 'cx', 'cy'].map((attr) => el.getAttribute(attr)),
      );
    const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
    const changes: SequenceSnapshot[] = [];
    const unsubscribe = player.subscribe((s) => changes.push(s));
    try {
      player.seek(7500);
      const before = geometry(host);
      const step = player.exportSVG('zoom');
      if (!step.ok) throw new Error(JSON.stringify(step.diagnostics));
      const still = parse(step.value);
      const full = parse(chart.export('svg'));
      const csv = chart.export('csv');
      const png = await chart.export('png', { embedFonts: false });
      const gif = await chart.export('gif', { fps: 5, durationMs: 400, embedFonts: false });
      const signature = async (blob: Blob, n: number) =>
        Array.from(new Uint8Array(await blob.slice(0, n).arrayBuffer()));
      const unchanged = JSON.stringify(before) === JSON.stringify(geometry(host));
      const snapshot = changes.at(-1);
      player.goTo('zoom');
      const matches = JSON.stringify(geometry(host)) === JSON.stringify(geometry(still));
      host.style.width = '320px';
      player.seek(7150);
      chart.resize();
      chart.setTheme({ darkMode: 'force' });
      const after = changes.at(-1);
      const liveWidth = host.querySelector('[data-oc-plot-clip]')?.getAttribute('width');
      return {
        snapshot,
        unchanged,
        matches,
        after,
        liveWidth: Number(liveWidth),
        series: series(still),
        full: series(full),
        ghosts: !!still.querySelector('.oc-ghost,[data-oc-note-motion]'),
        note: still.querySelector('[data-annotation-id="low"]')?.textContent,
        fullNotes: !!full.querySelector('[data-annotation-id="low"],[data-oc-plot-clip]'),
        png: await signature(png, 4),
        gif: await signature(gif, 3),
        csv,
      };
    } finally {
      unsubscribe();
      chart.destroy();
      host.remove();
    }
  }, modules);
  expect(result).toMatchObject({
    snapshot: { timeMs: 7500, stepId: 'zoom', playing: false },
    after: { timeMs: 7150, stepId: 'zoom', playing: false },
    unchanged: true,
    matches: true,
    series: ['North'],
    full: ['South', 'North', 'West'],
    ghosts: false,
    note: expect.stringContaining('April low'),
    fullNotes: false,
    png: [137, 80, 78, 71],
    gif: [71, 73, 70],
    csv: expect.stringContaining('2024-12-01'),
  });
  expect(result.liveWidth).toBeGreaterThan(100);
  expect(result.liveWidth).toBeLessThan(320);
});

test('a reader can turn off motion during playback and navigate directly to settled views', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(url);
  const host = page.locator('[data-sequence]');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(host).toHaveAttribute('data-playing', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(host).toHaveAttribute('data-playing', 'false');
  await page.getByRole('slider').fill('7150');
  await expect(host).toHaveAttribute('data-time', '7150');
  const frame = () => host.locator('.oc-mark-line path').first().getAttribute('d');
  const zoom = await frame();
  await expect(host.locator('[data-oc-note-motion]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Zoom to spring' }).click();
  await expect(host).toHaveAttribute('data-time', '8000');
  expect(await frame()).toBe(zoom);
  await page.getByRole('button', { name: 'Full chart' }).click();
  await expect(host.locator('.oc-mark-line')).toHaveCount(3);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(host).toHaveAttribute('data-playing', 'false');
});
