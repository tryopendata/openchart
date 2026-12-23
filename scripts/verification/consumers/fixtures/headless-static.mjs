/**
 * A Node service with no DOM: validates and compiles a chart, writes it in the compact
 * model-output format and reads it back, then renders it and a sequence step to static SVG. It
 * uses the package root and subpath entries only.
 */
import { formatNumber } from '@opendata-ai/openchart-core';
import { compileChart, validateSpec } from '@opendata-ai/openchart-engine';
import { prepareChartGeneration } from '@opendata-ai/openchart-engine/generation';
import { chartSequence } from '@opendata-ai/openchart-vanilla/sequence';
import { renderSequenceStepSVG, renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';

const barSpec = {
  mark: 'bar',
  chrome: { title: 'Packed release check' },
  data: [
    { region: 'North', value: 1250 },
    { region: 'South', value: 830 },
    { region: 'West', value: 410 },
  ],
  encoding: {
    x: { field: 'region', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
};

// Sequences apply to single-panel line charts.
const lineSpec = {
  mark: 'line',
  data: [
    { date: '2024-01-01', rate: 51, region: 'North' },
    { date: '2024-02-01', rate: 42, region: 'North' },
    { date: '2024-01-01', rate: 107, region: 'South' },
    { date: '2024-02-01', rate: 104, region: 'South' },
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
  steps: [{ id: 'north', atMs: 500, durationMs: 400, spec: { transform: [{ filter: { field: 'region', equal: 'North' } }] } }],
};

const seriesKeys = (svg) =>
  [...new Set([...svg.matchAll(/class="[^"]*\boc-mark-line\b[^"]*"[^>]*data-key="([^"]+)"/g)].map((match) => match[1]))].sort();

export default function headlessStatic() {
  const svg = renderStaticSVG(barSpec, { width: 480, height: 300, idPrefix: 'packed' });
  const step = renderSequenceStepSVG(lineSpec, sequence, 'north', { width: 480, height: 300, idPrefix: 'step' });
  if (!step.ok) throw new Error(`Sequence step failed: ${JSON.stringify(step.diagnostics)}`);
  const generation = prepareChartGeneration({
    fields: [
      { name: 'region', type: 'nominal' },
      { name: 'value', type: 'quantitative' },
    ],
    marks: ['bar'],
  }).value;
  const decoded = generation.decode(generation.encode(barSpec).value, barSpec.data);
  return {
    generated: decoded.value.spec,
    valid: validateSpec(barSpec).valid,
    formatted: formatNumber(1234567),
    compiledBars: compileChart(barSpec, { width: 480, height: 300 }).marks.map((mark) => mark.data?.region),
    viewBox: /^<svg[^>]* viewBox="([^"]+)"/.exec(svg)?.[1],
    hasTitle: svg.includes('>Packed release check<'),
    lineSeries: seriesKeys(renderStaticSVG(lineSpec, { width: 480, height: 300 })),
    stepSeries: seriesKeys(step.value),
    sequenceBinding: typeof chartSequence(sequence),
  };
}
