/** Exercise the same mounted story by clock, direct seeks and rewinding from the end. */
import { expect, test } from '@playwright/test';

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
