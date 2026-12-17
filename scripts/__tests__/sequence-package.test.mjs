/**
 * The published sequence entries as consumers use them: a Node application without browser
 * globals, a TypeScript project reading the declarations, and minified bundles whose sequence
 * code must stay behind the subpaths that opt in.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { sequenceAt, sequenceSchedule } from '@opendata-ai/openchart-core';
import {
  prepareSequence,
  sequenceCapability,
  validateSequence,
} from '@opendata-ai/openchart-engine';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { renderSequenceStepSVG, renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import ts from 'typescript';
import { checkSequenceBundle, consumerMap } from '../check-library-bundle.mjs';

test('the portable JSON, headless target and settled step travel through built package entries', () => {
  const base = {
    mark: 'line',
    data: [
      { date: '2024-01-01', rate: 51, region: 'North' },
      { date: '2024-02-01', rate: 42, region: 'North' },
      { date: '2024-03-01', rate: 107, region: 'South' },
      { date: '2024-04-01', rate: 104, region: 'South' },
    ],
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'rate', type: 'quantitative' },
      color: { field: 'region', type: 'nominal' },
    },
  };
  const sequence = {
    version: 1,
    start: 'manual',
    steps: [
      {
        id: 'north',
        atMs: 500,
        durationMs: 400,
        spec: { transform: [{ filter: { field: 'region', equal: 'North' } }] },
      },
    ],
  };
  assert.equal(sequenceCapability(base).ok, true);
  assert.equal(validateSequence(sequence).ok, true);
  const plan = prepareSequence(base, sequence);
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.value.resolveStep('north').value.series, ['North']);
  assert.equal(sequenceAt(plan.value.schedule, 700).stepId, 'north');
  assert.deepEqual(sequenceSchedule(sequence).value, plan.value.schedule);
  assert.equal(typeof chartSequence(sequence), 'object');
  const lineKeys = (svg) => [...svg.matchAll(/class="[^"]*\boc-mark-line\b[^"]*" data-key="([^"]+)"/g)].map((m) => m[1]);
  // The base draws both regions, so the step's single line comes from its filter.
  assert.deepEqual(lineKeys(renderStaticSVG(base, { width: 600, height: 400 })), ['North', 'South']);
  const svg = renderSequenceStepSVG(base, sequence, 'north');
  assert.equal(svg.ok, true, JSON.stringify(svg.diagnostics));
  assert.deepEqual(svg.warnings, []);
  assert.deepEqual(lineKeys(svg.value), ['North']);
});

const { build } = createRequire(import.meta.resolve('tsup'))('esbuild');

async function bundle(contents) {
  const { outputFiles } = await build({
    ...consumerMap,
    stdin: { contents, resolveDir: process.cwd() },
    bundle: true,
    format: 'esm',
    minify: true,
    write: false,
    logLevel: 'error',
    external: ['gifenc'],
  });
  return outputFiles;
}

const typedConsumer = `
  import { sequenceAt, sequenceSchedule, type ChartSpec } from '@opendata-ai/openchart-core';
  import { prepareSequence, sequenceCapability, validateSequence } from '@opendata-ai/openchart-engine';
  import { createChart, type UpdateOptions } from '@opendata-ai/openchart-vanilla';
  import {
    chartSequence, type SequenceBinding, type SequenceDiagnostic, type SequenceResult,
    type SequenceSnapshot, type SequenceSpec, type ChartSequenceController,
  } from '@opendata-ai/openchart-vanilla/sequence';
  import { renderSequenceStepSVG, renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';

  declare const base: ChartSpec;
  const spec: SequenceSpec = {
    version: 1, steps: [{ id: 'return', atMs: 1000, durationMs: 500, spec: {} }],
  };
  const sequence: SequenceBinding = chartSequence(spec);
  const chart = createChart(document.body, base, {
    sequence, onSequenceDiagnostic: (problem: SequenceDiagnostic) => console.warn(problem.path),
  });
  const player: ChartSequenceController | null = chart.sequence;
  const unsubscribe = player?.subscribe((frame: SequenceSnapshot) => console.log(frame.timeMs));
  if (sequenceCapability(base).ok && validateSequence(spec).ok) {
    const schedule = sequenceSchedule(spec);
    const plan = prepareSequence(base, spec);
    if (schedule.ok && plan.ok) {
      const { stepId } = sequenceAt(schedule.value, 1250);
      plan.value.resolveStep(stepId);
      player?.seek(1250);
      player?.exportSVG(stepId);
      const still: SequenceResult<string> = renderSequenceStepSVG(base, spec, stepId);
    }
  }
  unsubscribe?.();
  chart.update(base, { sequence: null });
  const acceptsRawSpec: SequenceSpec extends UpdateOptions['sequence'] ? true : false = false;
  chart.destroy();
`;

test('a TypeScript consumer can attach, inspect, export and remove a sequence', () => {
  const file = resolve('consumer.mts');
  const options = { module: ts.ModuleKind.NodeNext, strict: true, noEmit: true, types: [] };
  const host = ts.createCompilerHost(options);
  const read = host.readFile;
  host.readFile = (path) => (path === file ? typedConsumer : read(path));
  const program = ts.createProgram([file], options, host);
  assert.equal(ts.formatDiagnostics(ts.getPreEmitDiagnostics(program), host), '');
});

test('the built chart retains the player only when the consumer opts in', async () => {
  const chart = "import { createChart } from '@opendata-ai/openchart-vanilla';";
  const ordinary = await bundle(`${chart} export { createChart };`);
  await checkSequenceBundle('createChart', ordinary);

  const optedIn = await bundle(`
    ${chart}
    import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
    export const mount = (node, base, spec) => createChart(node, base, { sequence: chartSequence(spec) });
  `);
  await checkSequenceBundle('chartSequence', optedIn);
  await assert.rejects(
    checkSequenceBundle('createChart', optedIn),
    /createChart retained unexpected sequence code: .*\/player\.ts/,
  );
});

test('ordinary static imports reject even a timing-only leak from the core barrel', async () => {
  const svg = "export { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';";
  await checkSequenceBundle('renderStaticSVG', await bundle(svg));
  const leaked = await bundle(`${svg} export { sequenceAt } from '@opendata-ai/openchart-core';`);
  await assert.rejects(checkSequenceBundle('renderStaticSVG', leaked), {
    message: 'renderStaticSVG retained unexpected sequence code: packages/core/src/motion/sequence.ts',
  });
});

test('the bundled static entry renders Zoom in Node without bringing in playback', async () => {
  const files = await bundle(`
    export { rates, sequence } from './examples/src/data/chart-sequences.ts';
    export { renderSequenceStepSVG } from '@opendata-ai/openchart-vanilla/static';
  `);
  await checkSequenceBundle('renderSequenceStepSVG', files);
  await assert.rejects(checkSequenceBundle('chartSequence', files), {
    message: 'chartSequence retained unexpected sequence code: packages/vanilla/src/sequence/static.ts',
  });
  const js = files.find((file) => file.path.endsWith('.js'));
  const app = await import(`data:text/javascript;base64,${Buffer.from(js.contents).toString('base64')}`);
  for (const width of [320, 640]) {
    const still = app.renderSequenceStepSVG(app.rates(), app.sequence(), 'zoom', {
      width,
      height: 420,
    });
    assert.equal(still.ok, true, JSON.stringify(still.diagnostics));
    assert.deepEqual(still.warnings, []);
    assert.match(still.value, new RegExp(`viewBox="0 0 ${width} 420"`));
    const keys = [...still.value.matchAll(/data-key="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(keys, ['North']);
    assert.match(still.value, />April low</);
    assert.doesNotMatch(still.value, /oc-animate/);
  }
});

test('preparation alone cannot satisfy a playback import', async () => {
  const files = await bundle("export { prepareSequence } from '@opendata-ai/openchart-engine';");
  await assert.rejects(checkSequenceBundle('chartSequence', files), {
    message: 'chartSequence is missing sequence code: packages/vanilla/src/sequence/player.ts',
  });
});
