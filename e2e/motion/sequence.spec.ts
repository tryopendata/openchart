/**
 * Chart sequence playback in a real browser. The Testing / Chart sequences
 * story is exercised by clock, direct seeks and rewinding from the end; the
 * public mount with live measurements, rasterization and preferences; and the
 * gallery's keyboard playback controls on the public timeline.
 */
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { SequenceSnapshot } from '../../packages/vanilla/src/sequence';

const url = '/?story=testing--chart-sequences--rates&mode=preview';
const changes = [
  [0, 1200],
  [3000, 400],
  [5000, 800],
  [7000, 1000],
  [10000, 900],
];
const times = [
  ...new Set(
    changes
      .flatMap(([start, duration]) => [
        Math.max(0, start - 1),
        start,
        ...[0.05, 0.15, 0.3, 0.5, 0.9].map((p) => start + duration * p),
        start + duration - 1,
        start + duration,
        start + duration + 1,
      ])
      .filter((t) => t <= 10900),
  ),
].sort((a, b) => a - b);

for (const width of [320, 640]) {
  for (const long of [true, false]) {
    test(`sequence frames agree at ${width}px with ${long ? 'long' : 'folded'} data`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.goto(url);
      if (long) await page.getByLabel('Long form').check();
      if (width === 320) await page.getByLabel('320 px').check();
      const host = page.locator('[data-sequence]');
      await expect(host).toHaveAttribute('data-step', 'base');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await expect(host.locator('.oc-mark-line')).toHaveCount(3);
      const results = await page.evaluate((samples) => {
        const host = document.querySelector<HTMLElement>('[data-sequence]')!;
        const control = document.querySelector<HTMLInputElement>('input[type="range"]')!;
        const seek = (ms: number) => {
          control.value = String(ms);
          control.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const button = (name: string) =>
          Array.from(document.querySelectorAll('button'))
            .find((b) => b.textContent === name)!
            .click();
        const state = () => {
          const match =
            '[data-oc-plot-clip],.oc-marks path,.oc-marks circle,.oc-axis-tick,.oc-gridline,.oc-annotations *, .oc-endpoint-labels *, .oc-legend *';
          const picture = Array.from(host.querySelectorAll<SVGElement>(match), (el) => {
            const css = getComputedStyle(el);
            return [
              el.tagName,
              el.textContent,
              css.opacity,
              css.stroke,
              css.fontSize,
              css.translate,
              css.scale,
              ...[
                'x',
                'y',
                'd',
                'cx',
                'cy',
                'r',
                'width',
                'height',
                'x1',
                'x2',
                'y1',
                'y2',
                'transform',
                'points',
                'stroke-dashoffset',
              ].map((a) => el.getAttribute(a)),
            ];
          });
          return JSON.stringify([host.dataset.step, picture]);
        };
        const fresh = state();
        const original = window.requestAnimationFrame;
        const cancel = window.cancelAnimationFrame;
        const pending = new Map<number, FrameRequestCallback>();
        let handle = 0;
        window.requestAnimationFrame = (fn) => {
          pending.set(++handle, fn);
          return handle;
        };
        window.cancelAnimationFrame = (id) => {
          pending.delete(id);
        };
        const advance = (ms: number) => {
          const queue = [...pending.values()];
          pending.clear();
          for (const fn of queue) fn(ms + 1000);
        };
        try {
          button('Play');
          const played = new Map<number, string>();
          const mismatches: string[] = [];
          for (const ms of samples) {
            advance(ms);
            if (Number(host.dataset.time) !== ms)
              mismatches.push(`clock at ${ms} showed ${host.dataset.time}`);
            played.set(ms, state());
          }
          const final = state();
          const clean = final.replace(/^\["return"/, '["base"') === fresh;
          const stops = host.dataset.playing === 'false' && host.dataset.step === 'return';
          for (const ms of [...samples].reverse()) {
            seek(ms);
            if (state() !== played.get(ms)) mismatches.push(`rewind at ${ms}`);
          }
          for (const ms of samples) {
            button('Full chart');
            seek(ms);
            if (state() !== played.get(ms)) mismatches.push(`direct at ${ms}`);
          }
          seek(7500);
          const ring = host.querySelector<SVGElement>('.oc-annotation-dot')!;
          const line = host.querySelector<SVGPathElement>('.oc-mark-line path')!;
          const x = Number(ring.getAttribute('cx'));
          const y = Number(ring.getAttribute('cy'));
          let lo = 0,
            hi = line.getTotalLength();
          for (let i = 0; i < 22; i++) {
            const mid = (lo + hi) / 2;
            if (line.getPointAtLength(mid).x < x) lo = mid;
            else hi = mid;
          }
          const error = Math.abs(line.getPointAtLength(lo).y - y);
          seek(8000);
          const labels = Array.from(
            host.querySelectorAll('.oc-annotation-label'),
            (el) => el.textContent,
          );
          const series = Array.from(host.querySelectorAll('.oc-mark-line'), (el) =>
            el.getAttribute('data-key'),
          );
          return { mismatches, clean, stops, error, labels, series };
        } finally {
          window.requestAnimationFrame = original;
          window.cancelAnimationFrame = cancel;
        }
      }, times);
      expect(results.mismatches).toEqual([]);
      expect(results.clean).toBe(true);
      expect(results.stops).toBe(true);
      expect(results.error).toBeLessThanOrEqual(1);
      expect(results.labels).toEqual(['Spring', 'April low']);
      expect(results.series).toEqual(['North']);
    });
  }
}

// Public mount: live browser measurements, rasterization and preferences.

const file = (relative: string) => `/@fs${path.resolve(__dirname, '../..', relative)}`;
const modules = {
  mount: file('packages/vanilla/src/mount.ts'),
  binding: file('packages/vanilla/src/sequence/index.ts'),
  fixture: file('examples/src/data/chart-sequences.ts'),
};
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

// Gallery keyboard playback controls on the public timeline.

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
