/**
 * Flow line keys: what the width and color keys contain, when they are hidden or omitted,
 * their formats and titles, and validation of their scale and legend fields.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { mapCompileErrors } from './fixtures/rejection';
import {
  allLineKeys,
  bottom,
  inlineMap,
  lineRows,
  lines,
  nominal,
  points,
  quantitative,
  stateMap,
  viewport,
} from './lines-legend.test-support';

it.each([
  ['default', undefined, [1, 5.5, 10]],
  ['authored', [2, 8], [2, 5, 8]],
] as const)('keys the resolved %s stroke widths and domain', (_, range, widths) => {
  const spec = inlineMap(10);
  const layout = compileGeoMap(
    {
      ...spec,
      lines: {
        ...spec.lines,
        size: { ...lines.size, scale: range ? { range: [...range] } : undefined },
        color: { value: '#165582' },
      },
    },
    viewport,
  );
  expect(layout.views).toBeUndefined();
  const key = layout.lineSizeLegend!;
  expect(key).toMatchObject({ type: 'line-size', title: 'Trips', stroke: '#165582' });
  expect(key.samples.map(({ value, label, strokeWidth }) => [value, label, strokeWidth])).toEqual(
    [0, 50, 100].map((value, index) => [value, String(value), widths[index]]),
  );
  expect(key.samples.map(({ value, strokeWidth }) => [value, strokeWidth])).toEqual(
    layout.lineMarks
      .slice()
      .reverse()
      .map(({ data, strokeWidth }) => [data.volume, strokeWidth]),
  );
});

it.each(['nominal', 'ordinal'] as const)('keys %s stroke colors in the views layout', (type) => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: {
        ...lines,
        color: {
          ...nominal('kind'),
          type,
          title: 'Route type',
          scale: { range: ['#165582', '#903c69'] },
        },
      },
    },
    viewport,
  );
  const key = layout.lineCategoricalLegend!;
  expect(layout.views?.[0].viewId).toBe('root');
  expect(key.textRows?.map(({ text, role }) => [text, role])).toEqual([['Route type', 'title']]);
  expect(key.entries).toEqual([
    { label: 'Domestic', color: '#165582', shape: 'line' },
    { label: 'International', color: '#903c69', shape: 'line' },
  ]);
  expect(layout.views?.[0].lineMarks?.map(({ data, stroke }) => [data.kind, stroke])).toEqual([
    ['International', '#903c69'],
    ['Domestic', '#165582'],
    ['Domestic', '#165582'],
  ]);
  expect(key.bounds.y).toBeLessThan(layout.area.y);
  expect(layout.lineSizeLegend?.stroke).toBe(layout.theme.colors.neutral[400]);
});

const quantitativeLineColor = {
  ...quantitative('rate'),
  title: 'Route rate',
  format: '.1f',
  scale: { range: ['#165582', '#903c69'] },
};

it('uses the same quantile boundary and colors for the line key and marks', () => {
  const layout = compileGeoMap(
    { ...stateMap, lines: { ...lines, color: quantitativeLineColor } },
    viewport,
  );
  const key = layout.lineContinuousLegend!;
  expect(key).toMatchObject({ mode: 'binned' });
  expect(key.textRows?.map(({ text }) => text)).toEqual(['Route rate']);
  expect(key.ticks.map(({ label }) => label)).toEqual(['20.0']);
  expect(key.bins.map(({ color }) => color)).toEqual(['#165582', '#903c69']);
  expect(layout.lineMarks.map(({ data, stroke }) => [data.rate, stroke])).toEqual([
    [40, key.bins[1].color],
    [20, key.bins[1].color],
    [10, key.bins[0].color],
  ]);
});

it('formats each side-column key with its own breaks and formatter', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      data: [
        { id: '06', value: 100 },
        { id: '48', value: 300 },
        { id: '36', value: 500 },
      ],
      encoding: {
        key: nominal('id'),
        color: {
          ...quantitative('value'),
          format: '$.0f',
          scale: { type: 'threshold', domain: [250] },
        },
      },
      legend: { position: 'right' },
      points: {
        ...points,
        color: {
          ...quantitative('rate'),
          format: '+.0f',
          scale: { type: 'threshold', domain: [3] },
        },
      },
      lines: { ...lines, size: undefined, color: quantitativeLineColor },
    },
    viewport,
  );
  const keys = [
    layout.continuousLegend!,
    layout.pointContinuousLegend!,
    layout.lineContinuousLegend!,
  ];
  expect(keys.map((key) => key.position)).toEqual(['right', 'right', 'right']);
  expect(
    keys.map((key) =>
      key.textRows?.filter(({ role }) => role === 'context').map(({ text }) => text),
    ),
  ).toEqual([
    ['< $250', '≥ $250'],
    ['< +3', '≥ +3'],
    ['< 20.0', '≥ 20.0'],
  ]);
  expect(keys.slice(1).map((key, index) => key.bounds.y - bottom(keys[index].bounds))).toEqual([
    16, 16,
  ]);
});

it('hides only the line key whose channel sets legend to null', () => {
  const full = compileGeoMap(stateMap, viewport);
  const noWidth = compileGeoMap(
    { ...stateMap, lines: { ...lines, size: { ...quantitative('volume'), legend: null } } },
    viewport,
  );
  const noColor = compileGeoMap(
    { ...stateMap, lines: { ...lines, color: { ...nominal('kind'), legend: null } } },
    viewport,
  );
  expect(allLineKeys(noWidth)).toEqual([null, full.lineCategoricalLegend, null]);
  expect(allLineKeys(noColor)).toEqual([
    expect.objectContaining({ type: 'line-size', samples: full.lineSizeLegend?.samples }),
    null,
    null,
  ]);
  expect(noWidth.lineMarks.map(({ strokeWidth }) => strokeWidth)).toEqual(
    full.lineMarks.map(({ strokeWidth }) => strokeWidth),
  );
});

it('hides all line keys with the map legend switch', () => {
  const layout = compileGeoMap({ ...stateMap, legend: { show: false } }, viewport);
  expect(allLineKeys(layout)).toEqual([null, null, null]);
  expect(layout.lineMarks.map(({ key, strokeWidth }) => [key, strokeWidth])).toEqual([
    ['36|06', 10],
    ['48|36', 5.5],
    ['06|48', 1],
  ]);
});

it.each([0, 5])('omits the width key when every width value is %i', (volume) => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: { ...lines, data: lineRows.map((row) => ({ ...row, volume })) },
    },
    viewport,
  );
  expect(allLineKeys(layout)).toEqual([
    null,
    expect.objectContaining({ type: 'categorical' }),
    null,
  ]);
  expect(layout.lineMarks.map(({ strokeWidth }) => strokeWidth)).toEqual(
    Array(3).fill(volume === 0 ? 1 : 10),
  );
});

it('omits the quantitative key when all color values are non-finite', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: {
        ...lines,
        color: quantitativeLineColor,
        data: lineRows.map((row, i) => ({ ...row, rate: [null, 'unknown', Infinity][i] })),
      },
    },
    viewport,
  );
  expect(allLineKeys(layout)).toEqual([expect.objectContaining({ type: 'line-size' }), null, null]);
  expect(layout.lineMarks.map(({ stroke }) => stroke)).toEqual(
    Array(3).fill(layout.theme.colors.mapNoDataFill ?? layout.theme.colors.neutral[100]),
  );
});

it('keeps keys for the scales even when all routes are unplaced', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: { ...lines, data: lineRows.map((row) => ({ ...row, from: 'Unknown' })) },
    },
    viewport,
  );
  expect(layout.lineMarks).toEqual([]);
  expect(layout.warnings.find(({ code }) => code === 'UNPLACED_LINES')?.context).toEqual({
    count: 3,
    keys: ['Unknown|48', 'Unknown|36', 'Unknown|06'],
  });
  expect(layout.lineCategoricalLegend?.entries).toEqual([
    { label: 'Domestic', color: '#165582', shape: 'line' },
    { label: 'International', color: '#903c69', shape: 'line' },
  ]);
  expect(
    layout.lineSizeLegend?.samples.map(({ label, strokeWidth }) => [label, strokeWidth]),
  ).toEqual([
    ['0', 1],
    ['50', 5.5],
    ['100', 10],
  ]);
});

it('drops the line color band when it would leave too little map height', () => {
  const spec = { ...stateMap, lines: { ...lines, size: undefined } };
  const options = { ...viewport, height: 76 };
  const diagnostics: string[] = [];
  const layout = compileGeoMap(spec, {
    ...options,
    onDiagnostic: ({ code }) => diagnostics.push(code),
  });
  expect(allLineKeys(layout)).toEqual([null, null, null]);
  expect(diagnostics).toContain('MAP_LEGEND_DROPPED');
  expect(layout.area).toEqual(compileGeoMap({ ...spec, lines: undefined, points }, options).area);
});

it('leaves line keys empty for an empty map frame', () => {
  expect(allLineKeys(compileGeoMap(stateMap, { width: 12, height: 12 }))).toEqual([
    null,
    null,
    null,
  ]);
});

it('compiles unchanged line color keys at different playback periods', () => {
  const spec: GeoMapSpec = {
    ...stateMap,
    legend: { position: 'bottom' },
    data: [
      { id: '06', year: 2020, value: 3 },
      { id: '06', year: 2021, value: 7 },
    ],
    encoding: { key: nominal('id'), color: quantitative('value'), time: quantitative('year') },
    lines: { ...lines, size: undefined },
  };
  const early = compileGeoMap(spec, { ...viewport, playbackT: 0 });
  const late = compileGeoMap(spec, { ...viewport, playbackT: 1 });
  expect(early.lineCategoricalLegend?.entries).toEqual([
    { label: 'Domestic', color: '#165582', shape: 'line' },
    { label: 'International', color: '#903c69', shape: 'line' },
  ]);
  expect(late.lineCategoricalLegend).toEqual(early.lineCategoricalLegend);
  expect(late.lineMarks).toEqual(early.lineMarks);
});

it('keeps both overlay keys beneath the feature band legend', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      data: [
        { id: '06', value: 51 },
        { id: '48', value: 23 },
      ],
      encoding: { key: nominal('id'), color: quantitative('value') },
      points,
      legend: { position: 'top-left' },
    },
    viewport,
  );
  const feature = layout.continuousLegend!;
  const point = layout.pointCategoricalLegend!;
  const line = layout.lineCategoricalLegend!;
  expect(bottom(feature.bounds)).toBeLessThanOrEqual(layout.area.y);
  expect(point.bounds.y).toBeGreaterThan(layout.area.y);
  expect(line.bounds.y).toBeGreaterThanOrEqual(bottom(point.bounds) + 16);
});

it('rejects line ranges that are not arrays at their authored paths', () => {
  const { lines: inlineLines, ...map } = inlineMap(10);
  const spec = {
    ...map,
    lines: {
      ...inlineLines,
      size: { ...lines.size, scale: { range: { wrong: 'shape' } } },
      color: { ...nominal('kind'), scale: { range: '#165582' } },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected array at /lines/size/scale/range, got an object',
    'Expected array at /lines/color/scale/range, got "#165582"',
  ]);
});

it('rejects line legend titles that are not text', () => {
  const spec = {
    ...stateMap,
    lines: {
      ...lines,
      size: { ...quantitative('volume'), title: { value: 'Trips' } },
      color: { ...nominal('kind'), title: 42 },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected string at /lines/size/title, got an object',
    'Expected string at /lines/color/title, got 42',
  ]);
});

it('rejects line formats that are not strings', () => {
  const { lines: routes, ...map } = inlineMap(10);
  const spec = {
    ...map,
    lines: {
      ...routes,
      size: { ...quantitative('volume'), format: 42 },
      color: { ...quantitative('rate'), format: { toString: null } },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected string at /lines/size/format, got 42',
    'Expected string at /lines/color/format, got an object',
  ]);
});

it('rejects a threshold domain that is not an array', () => {
  const spec = {
    ...stateMap,
    lines: {
      ...lines,
      color: {
        ...quantitative('rate'),
        scale: { type: 'threshold', domain: '20', range: ['#165582', '#903c69'] },
      },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    'Expected array at /lines/color/scale/domain, got "20"',
  ]);
});

it('rejects a line color scale bin count, which map scales do not have', () => {
  const spec = {
    ...stateMap,
    lines: {
      ...lines,
      color: { ...quantitativeLineColor, scale: { ...quantitativeLineColor.scale, bins: 2 } },
    },
  };
  expect(mapCompileErrors(spec, viewport)).toEqual([
    '/lines/color/scale/bins: Unknown field "bins" at /lines/color/scale',
  ]);
});

it('keys the default width and paints when authored ranges contain empty slots', () => {
  const sizeRange: unknown[] = Array(2);
  sizeRange[1] = 8;
  const colorRange: unknown[] = Array(2);
  colorRange[1] = '#903c69';
  const layout = compileGeoMap(
    {
      ...stateMap,
      lines: {
        ...lines,
        size: { ...lines.size, scale: { range: sizeRange } },
        color: { ...nominal('kind'), scale: { range: colorRange } },
      },
    },
    viewport,
  );
  const [a, b] = layout.theme.colors.categorical;
  expect(
    layout.lineSizeLegend?.samples.map(({ value, strokeWidth }) => [value, strokeWidth]),
  ).toEqual([
    [0, 1],
    [50, 5.5],
    [100, 10],
  ]);
  expect(layout.lineCategoricalLegend?.entries).toEqual([
    { label: 'Domestic', color: a, shape: 'line' },
    { label: 'International', color: b, shape: 'line' },
  ]);
  expect(layout.lineMarks.map(({ stroke }) => stroke)).toEqual([b, a, a]);
});

it('formats a fractional side-column breakpoint as a percentage', () => {
  const layout = compileGeoMap(
    {
      ...stateMap,
      legend: { position: 'right' },
      lines: {
        ...lines,
        size: undefined,
        data: lineRows.map((row) => ({ ...row, rate: row.rate / 100 })),
        color: {
          ...quantitative('rate'),
          format: 'percent',
          scale: { type: 'threshold', domain: [0.25] },
        },
      },
    },
    viewport,
  );
  expect(
    layout.lineContinuousLegend?.textRows
      ?.filter(({ role }) => role === 'context')
      .map(({ text }) => text),
  ).toEqual(['< 25%', '≥ 25%']);
});
