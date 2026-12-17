/** Discovery, series selection, domain fitting and clipping for sequence destinations. */

import type { CompileOptions, SequenceFilter, SequenceViewSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { prepareBase } from '../base';
import { sequenceCapability } from '../capability';
import { resolveDomains } from '../domains';
import { selectSeries } from '../selection';
import type { Selection } from '../types';
import { context, north, rates, sequence, value, zoom } from './rates';

it('filters the regional field produced by fold and keeps the base order', () => {
  expect(value(sequenceCapability(rates())).series).toEqual(['South', 'North', 'West']);
  expect(value(selectSeries(context(), sequence().steps[1].spec))).toEqual(north());
});

it('fits before zoom and preserves inherited axes', () => {
  const c = context();
  expect(value(resolveDomains(c, north(), sequence().steps[2].spec))).toEqual(zoom);
  expect(value(resolveDomains(c, north(), {}))).toEqual(c.base.domains);
});

const year = [Date.UTC(2024, 0, 1), Date.UTC(2024, 11, 1)];
const spring: [string, string] = ['2024-03-01', '2024-06-01'];
const fit: SequenceViewSpec = { encoding: { y: { scale: { domain: 'filtered' } } } };
const xPath = 'encoding.x.scale.domain';
const yPath = 'encoding.y.scale.domain';

function freeze<T>(input: T): T {
  if (input && typeof input === 'object') {
    for (const child of Object.values(input)) freeze(child);
    Object.freeze(input);
  }
  return input;
}

function problem(code: string, path: string) {
  return {
    ok: false,
    diagnostics: [
      { code, path, message: expect.stringMatching(/\S/), suggestion: expect.stringMatching(/\S/) },
    ],
  };
}

it.each([false, true])('discovers axes and fits frozen North data (long=%s)', (long) => {
  const base = freeze(rates(long));
  expect(sequenceCapability(base)).toEqual({
    ok: true,
    warnings: [],
    value: {
      series: ['South', 'North', 'West'],
      domains: { x: year, y: [5, 130] },
      motion: true,
      annotationIds: [],
      xType: 'utc',
      yType: 'linear',
    },
  });
  const c = value(prepareBase(base));
  const view = freeze(sequence().steps[2].spec);
  const selected = value(selectSeries(c, view));
  expect(selected).toEqual({
    series: ['North'],
    hidden: ['South', 'West'],
    rows: rates(true).data.filter((row) => row.Region === 'North'),
  });
  expect(resolveDomains(c, selected, view)).toEqual({ ok: true, value: zoom, warnings: [] });
});

const base = rates(true);
function withChannels(changes: Record<string, unknown>) {
  return { ...base, encoding: { ...base.encoding, ...changes } };
}
const facet = withChannels({ facet: { field: 'Region' } });
const playback = withChannels({ time: { field: 'Date' } });
const ordinal = withChannels({ x: { field: 'Date', type: 'ordinal' } });
const log = withChannels({ y: { ...base.encoding.y, scale: { type: 'log' } } });
it.each([
  ['non-object', null, 'invalid-base', 'base'],
  ['non-line', { ...base, mark: 'bar' }, 'unsupported-chart', 'base.mark'],
  ['layers', { layer: [base] }, 'unsupported-chart', 'base.mark'],
  ['facet', facet, 'unsupported-channel', 'base.encoding.facet'],
  ['playback', playback, 'unsupported-channel', 'base.encoding.time'],
  ['ordinal x', ordinal, 'unsupported-encoding', 'base.encoding'],
  ['log y', log, 'unsupported-scale', 'base.encoding'],
  ['no color', withChannels({ color: undefined }), 'unsupported-encoding', 'base.encoding'],
] as const)('refuses %s before authoring', (_, chart, code, path) => {
  expect(sequenceCapability(freeze(chart))).toEqual(problem(code, path));
});

it('refuses a nonfinite viewport before compiling', () => {
  expect(sequenceCapability(null, { width: Infinity, height: 420 })).toEqual(
    problem('invalid-size', 'options'),
  );
});

it('refuses forced canvas', () => {
  expect(sequenceCapability(base, { width: 640, height: 420, renderer: 'canvas' })).toEqual(
    problem('unsupported-renderer', 'options.renderer'),
  );
});

it('retains authored hides and base row order with reverse selection and custom style domains', () => {
  const chart = rates(true);
  chart.hiddenSeries = ['South'];
  chart.animation = false;
  chart.annotations = [{ type: 'text', text: 'Low', id: 'low', x: '2024-04-01', y: 42 }];
  chart.encoding.x!.scale = { type: 'time' };
  const scale = { domain: ['West', 'South', 'North'], range: ['#101010', '#202020', '#303030'] };
  chart.encoding.color = { field: 'Region', type: 'nominal', scale };
  chart.encoding.strokeDash = {
    field: 'Region',
    type: 'nominal',
    scale: { domain: ['South', 'North', 'West'] },
  };
  chart.data[10].Rate = null;
  const options = { width: 640, height: 420, renderer: 'unknown' } as unknown as CompileOptions;
  expect(value(sequenceCapability(freeze(chart), options))).toEqual({
    series: ['North', 'West'],
    domains: { x: year, y: [6, 58] },
    motion: false,
    annotationIds: ['low'],
    xType: 'time',
    yType: 'linear',
  });
  const c = value(prepareBase(chart));
  const filter = { field: 'Region', oneOf: ['West', 'South', 'North'] };
  expect(value(selectSeries(c, { transform: [{ filter }] }))).toEqual({
    series: ['North', 'West'],
    hidden: ['South'],
    rows: chart.data.filter((r) => r.Region !== 'South'),
  });
});

it('selects whole series with CSV equality after authored clipping', () => {
  const chart = rates(true);
  for (const row of chart.data) if (row.Region === 'North') row.Region = '12';
  chart.encoding.y!.scale = { domain: [42, 50], clip: true };
  const c = value(prepareBase(freeze(chart)));
  expect(
    value(selectSeries(c, { transform: [{ filter: { field: 'Region', equal: 12 } }] })),
  ).toEqual({
    series: ['12'],
    hidden: [],
    rows: [chart.data[4], chart.data[7], chart.data[10], chart.data[13]],
  });
});

it.each<[string, SequenceFilter, string, string]>([
  [
    'wrong channel',
    { field: 'Rate', equal: 42 },
    'unsupported-filter',
    'transform[0].filter.field',
  ],
  ['unknown series', { field: 'Region', equal: 'East' }, 'empty-selection', 'transform[0].filter'],
  ['empty selection', { field: 'Region', oneOf: [] }, 'empty-selection', 'transform[0].filter'],
])('rejects a filter with %s', (_, filter, code, path) => {
  expect(selectSeries(context(), { transform: [{ filter }] })).toEqual(problem(code, path));
});

it('inherits actual limits and applies fit flags before pinning an exact override', () => {
  const chart = rates(true);
  chart.encoding.x!.scale = { domain: ['2024-02-01', '2024-09-01'] };
  chart.encoding.y!.scale = { domainMin: -100, domainMax: 999, zero: true, nice: true };
  const c = value(prepareBase(freeze(chart)));
  const selected = value(selectSeries(c, sequence().steps[1].spec));
  const x = [Date.UTC(2024, 1, 1), Date.UTC(2024, 8, 1)];
  expect(value(resolveDomains(c, selected, {}))).toEqual({ x, y: [-100, 999] });
  expect(value(resolveDomains(c, selected, fit))).toEqual({ x, y: [0, 55] });
  expect(value(resolveDomains(c, selected, sequence().steps[2].spec))).toEqual({
    x: zoom.x,
    y: [41.4, 54.6],
  });
  const exact: SequenceViewSpec = {
    encoding: { y: { scale: { domain: [42.2, 52.1], nice: true, zero: true } } },
  };
  expect(value(resolveDomains(c, selected, exact))).toEqual({ x, y: [42.2, 52.1] });
});

function readings(values: readonly unknown[]): Selection {
  const rows = values.map((Rate, i) => ({
    Date: new Date(Date.UTC(2024, i, 1)),
    Region: 'North',
    Rate,
  }));
  return freeze({ series: ['North'], hidden: ['South', 'West'], rows });
}

it.each([
  ['positive constant', [100, 100], [95, 105]],
  ['negative constant', [-4, -4], [-5, -3]],
  ['zero', [0], [-1, 1]],
  ['missing and nonfinite values', [null, 42, NaN, Infinity, '', '58'], [41.2, 58.8]],
] as const)('pads a fit for %s', (_, values, y) => {
  expect(value(resolveDomains(context(), readings(values), fit))).toEqual({ x: year, y });
});

it('uses the chart linear nice rule without a forced zero', () => {
  const view: SequenceViewSpec = { encoding: { y: { scale: { domain: 'filtered', nice: true } } } };
  expect(value(resolveDomains(context(), readings([42, 58]), view))).toEqual({
    x: year,
    y: [41, 59],
  });
});

it.each([
  ['empty fit', [null, NaN, -Infinity], 'empty-fit'],
  ['padding overflow', [Number.MAX_VALUE], 'invalid-domain'],
  ['span overflow', [-1e308, 1e308], 'invalid-domain'],
] as const)('reports %s at the fit request', (_, values, code) => {
  expect(resolveDomains(context(), readings(values), fit)).toEqual(problem(code, yPath));
});

it.each([
  ['impossible day', 'x', ['2024-02-30', '2024-04-01']],
  ['impossible local date', 'x', ['2024-01-01', '2024-04-31T00:00:00-05:00']],
  ['non-ISO date', 'x', ['3/1/2024', '2024-04-01']],
  ['short pair', 'x', ['2024-01-01']],
  ['reversed dates', 'x', ['2024-06-01', '2024-03-01']],
  ['equal dates', 'x', ['2024-03-01', '2024-03-01T00:00Z']],
  ['extra bound', 'y', [1, 2, 3]],
  ['equal values', 'y', [3, 3]],
  ['inverted values', 'y', [4, 3]],
  ['nonfinite bound', 'y', [0, Infinity]],
  ['overflowing range', 'y', [-1e308, 1e308]],
] as const)('rejects %s', (_, axis, domain) => {
  const view = { encoding: { [axis]: { scale: { domain } } } };
  expect(resolveDomains(context(), readings([42, 58]), view)).toEqual(
    problem('invalid-domain', axis === 'x' ? xPath : yPath),
  );
});

it('keeps a crossing without inventing an observation at an offset date or leap day', () => {
  const view: SequenceViewSpec = {
    encoding: {
      x: { scale: { domain: ['2024-02-28T23:30:00-01:00', '2024-02-29T02:00:00Z'] } },
      y: { scale: { domain: [28, 30] } },
    },
  };
  expect(value(resolveDomains(context(), readings([0, 1, 30]), view))).toEqual({
    x: [Date.UTC(2024, 1, 29, 0, 30), Date.UTC(2024, 1, 29, 2)],
    y: [28, 30],
  });
});

it.each([
  ['a missing observation', [10, null, null, null, null, null, 80]],
  ['a line outside y', [10, 20, 20, 20, 20, 20, 25]],
  ['disjoint x and y crossings', [10, 80, 90, 90, 90, 90, 90]],
] as const)('rejects an empty window with %s', (_, values) => {
  const view: SequenceViewSpec = {
    encoding: { x: { scale: { domain: spring } }, y: { scale: { domain: [40, 50] } } },
  };
  expect(resolveDomains(context(), readings(values), view)).toEqual(problem('empty-window', xPath));
});

it('does not connect separate series across a date window', () => {
  const c = value(prepareBase(freeze(base)));
  const filter = { field: 'Region', oneOf: ['West', 'South'] };
  const selected = value(selectSeries(c, { transform: [{ filter }] }));
  expect(selected).toEqual({
    series: ['South', 'West'],
    hidden: ['North'],
    rows: base.data.filter((r) => r.Region !== 'North'),
  });
  const view: SequenceViewSpec = { encoding: { y: { scale: { domain: [40, 50] } } } };
  expect(resolveDomains(c, selected, view)).toEqual(problem('empty-window', yPath));
});

it('reports an unplottable series at its filter when both limits are inherited', () => {
  const view = sequence().steps[1].spec;
  expect(resolveDomains(context(), readings([null, NaN]), { transform: view.transform })).toEqual(
    problem('empty-window', 'transform[0].filter'),
  );
});

it.each([
  ['step-after', [-0.5, 0.5]],
  ['monotone', [6.8, 6.9]],
] as const)('checks the actual %s curve between observations', (interpolate, window) => {
  const base = rates(true);
  base.data = [0, 10, 10].map((Rate, i) => ({
    Date: ['2024-01-01', '2024-01-11', '2024-01-21'][i],
    Rate,
    Region: 'North',
  }));
  base.mark = { type: 'line', interpolate };
  const c = value(prepareBase(base));
  const selected = value(selectSeries(c, {}));
  const probe = (domain: [number, number]) =>
    resolveDomains(c, selected, {
      encoding: {
        x: { scale: { domain: ['2024-01-05T23:00:00Z', '2024-01-06T01:00:00Z'] } },
        y: { scale: { domain } },
      },
    });
  expect(value(probe([...window])).y).toEqual(window);
  expect(probe([4.9, 5.1])).toEqual(problem('empty-window', xPath));
});

it('rejects the reserved fallback identity before two series can share one line key', () => {
  const chart = rates(true);
  chart.data = chart.data
    .filter((row) => row.Region !== 'West')
    .map((row) => ({ ...row, Region: row.Region === 'North' ? '__default__' : 'series' }));
  expect(sequenceCapability(chart)).toMatchObject(
    problem('invalid-series', 'base.encoding.color.field'),
  );
});
