/** Benchmarks one publisher changing twelve live charts in place. */
import assert from 'node:assert/strict';
import { onPage } from './replay.mjs';
import { verify } from './still.mjs';

const warmups = 4;
const samples = 20;

function summary(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = sorted.length / 2;
  return {
    median: (sorted[middle - 1] + sorted[middle]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
  };
}

/**
 * Converts Chromium's cumulative style recalculation time from seconds to milliseconds.
 * @throws {Error} When Chromium diagnostics are unavailable.
 */
async function styleTime(session) {
  const { metrics } = await session.send('Performance.getMetrics');
  return metrics.find(({ name }) => name === 'RecalcStyleDuration').value * 1000;
}

/**
 * Measures the synchronous refresh separately from time through two frame boundaries.
 * @throws {Error} If the refresh fails or any visible chart retains stale ink.
 */
async function change(page, session, fixtures, mode) {
  const before = await styleTime(session);
  const start = performance.now();
  const refreshMs = await page.evaluate((next) => window.live.refresh(next), mode);
  const observed = await page.evaluate(() => window.live.inspect());
  const readyMs = performance.now() - start;
  const styleMs = (await styleTime(session)) - before;
  for (const [index, fixture] of fixtures.entries()) verify(fixture, observed[index], mode);
  return { mode, refreshMs, readyMs, styleMs, ink: observed.map(({ heading }) => heading.ink) };
}

/**
 * Exercises a three-column page using the same compiled packages as the stills.
 * @throws {Error} If Playwright cannot create or release the publisher page.
 */
export async function benchmark(context, fixtures) {
  const record = {
    width: 1080,
    charts: fixtures.map(({ id }) => id),
    warmups,
    samples: [],
    errors: [],
    warnings: [],
  };
  await onPage(context, record, async (page) => {
    const session = await context.newCDPSession(page);
    await session.send('Performance.enable');
    record.mountMs = await page.evaluate(
      (items) => window.live.mount(items),
      fixtures.map((fixture) => ({ ...fixture, mode: 'light' })),
    );
    const initial = await page.evaluate(() => window.live.inspect());
    assert.equal(initial.length, 12, 'Expected twelve publisher charts');
    for (const [index, fixture] of fixtures.entries()) verify(fixture, initial[index], 'light');
    for (let i = 0; i < warmups + samples; i++) {
      const sample = await change(page, session, fixtures, i % 2 ? 'light' : 'dark');
      if (i >= warmups) record.samples.push(sample);
    }
    for (const key of ['refreshMs', 'readyMs', 'styleMs']) {
      record[key] = summary(record.samples.map((sample) => sample[key]));
    }
  });
  return record;
}
