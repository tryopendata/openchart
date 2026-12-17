/**
 * Frame cost for chart playback, measured apart from the test run because the result depends
 * on the host. Run with `bunx vitest bench --run src/playback` from packages/engine; the
 * functional 200-key case lives in chart-playback.test.ts.
 */
import { expect, test } from 'vitest';
import { compileChartPlayback } from '../chart-playback';
import { bubbleSpec, compileOptions, syntheticRows } from './chart-fixtures';

const playback = compileChartPlayback(bubbleSpec(syntheticRows(200, 10)), compileOptions);

// Vitest 5 exposes benchmarks through the test context.
test('draws 200 keys in under 2ms per frame', async ({ bench }) => {
  let run = 0;
  const result = await bench('marksAt', () => {
    // A new fractional playhead every call, so the last-frame cache never answers.
    playback.marksAt((run++ % 9) + 0.37);
  }).run({ iterations: 50, time: 0, warmup: true });
  console.log(JSON.stringify({ frames: result.latency.samplesCount, p50ms: result.latency.p50 }));
  expect(result.latency.p50).toBeLessThan(2);
});
