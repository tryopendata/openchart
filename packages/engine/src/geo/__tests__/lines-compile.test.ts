/**
 * Flow lines through compileGeoMap: drawing on inline and atlas basemaps, widths and draw
 * order, stroke colors, keys, text, tooltips, table rows and generated descriptions.
 */
import type { GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { resolveLineScales } from '../lines';
import { mapCompileErrors } from './fixtures/rejection';
import {
  alaska,
  cornerIslandMap as base,
  channel,
  featureEnds,
  quantitativeField as field,
  key,
  measure,
  options,
  pathCoordinates,
  spec,
  coordinateFieldEnds as startEnd,
  stateGeo,
  warning,
} from './lines-compile.test-support';

it('draws lines on an inline, lines-only basemap without join warnings', () => {
  const layout = compileGeoMap(spec({ ...featureEnds, data: [{ from: 'A', to: 'B' }] }), options);
  const [line] = layout.lineMarks;
  expect(layout.views).toBeUndefined();
  expect(layout.lineMarks).toEqual([
    {
      type: 'map-line',
      key: 'A|B',
      arrow: false,
      curve: 'arc',
      centerline: expect.stringMatching(/^M .* C /),
      shape: expect.stringMatching(/^M .* Z$/),
      startWidth: 0.75,
      cubic: Array.from({ length: 4 }, () => ({ x: expect.any(Number), y: expect.any(Number) })),
      length: expect.any(Number),
      x1: expect.any(Number),
      y1: expect.any(Number),
      x2: expect.any(Number),
      y2: expect.any(Number),
      stroke: layout.theme.colors.categorical[0],
      strokeWidth: 2,
      strokeOpacity: 0.85,
      casing: expect.any(String),
      data: { from: 'A', to: 'B' },
      aria: { label: 'A to B' },
      animationIndex: 0,
    },
  ]);
  expect(line.x1).toBeLessThan(line.x2);
  expect(layout.features.map(({ id, noData }) => [id, noData])).toEqual([
    ['A', undefined],
    ['B', undefined],
  ]);
  expect(layout.warnings).toEqual([]);
  expect([
    layout.lineSizeLegend,
    layout.lineCategoricalLegend,
    layout.lineContinuousLegend,
  ]).toEqual([null, null, null]);
});

it('draws albersUsa great circles as arcs on the root view, leaving the inset empty', () => {
  const layout = compileGeoMap(
    spec(
      {
        ...featureEnds,
        curve: 'great-circle',
        data: [
          { from: '06', to: '48' },
          { from: '02', to: '48' },
        ],
      },
      { ...stateGeo, insets: [{ ...alaska, featureIds: [...alaska.featureIds] }] },
    ),
    options,
  );
  expect(layout.lineMarks.map(({ key, curve, centerline }) => [key, curve, centerline])).toEqual([
    ['06|48', 'arc', expect.stringMatching(/^M [^MC]+ C [^MC]+$/)],
  ]);
  expect(layout.views?.map(({ viewId, lineMarks }) => [viewId, lineMarks])).toEqual([
    ['root', layout.lineMarks],
    ['alaska', undefined],
  ]);
  expect(layout.warnings.filter(({ code }) => code !== 'NULL_PROJECTION')).toEqual([
    expect.objectContaining({ code: 'MAP_LINES_VIEWS' }),
    expect.objectContaining({
      code: 'LINE_CURVE_FALLBACK',
      context: { curve: 'great-circle', projection: 'albersUsa' },
    }),
    warning(['02|48']),
  ]);
});

it('uses straight paths for planar great circles and warns once', () => {
  const layout = compileGeoMap(
    spec({
      ...featureEnds,
      curve: 'great-circle',
      data: [
        { from: 'A', to: 'B' },
        { from: 'B', to: 'A' },
      ],
    }),
    options,
  );
  // Straight chords that stop 2.5 px short of each anchor.
  const gapped = ({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) => {
    const t = 2.5 / Math.hypot(x2 - x1, y2 - y1);
    return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, x2 - (x2 - x1) * t, y2 - (y2 - y1) * t];
  };
  expect(
    layout.lineMarks.map(({ curve, centerline }) => {
      const coords = pathCoordinates(centerline);
      return [curve, [...coords.slice(0, 2), ...coords.slice(-2)]];
    }),
  ).toEqual(layout.lineMarks.map((mark) => ['straight', gapped(mark)]));
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['A|B', 'B|A']);
  expect(layout.warnings.map(({ code }) => code)).toEqual(['LINE_CURVE_FALLBACK']);
});

it('uses zero-based widths, draws widest first, and gives ties their input order', () => {
  const lines = {
    ...featureEnds,
    key,
    size: measure('count'),
    data: [
      { id: 'zero', from: 'A', to: 'B', count: 0 },
      { id: 'large', from: 'B', to: 'A', count: 20 },
      { id: 'medium', from: 'A', to: 'B', count: 10 },
      { id: 'also large', from: 'A', to: 'B', count: 20 },
    ],
  };
  const widths = (layer: GeoMapLinesLayer) =>
    compileGeoMap(spec(layer), options).lineMarks.map(({ key, strokeWidth, animationIndex }) => [
      key,
      strokeWidth,
      animationIndex,
    ]);
  expect(widths(lines)).toEqual([
    ['large', 10, 0],
    ['also large', 10, 1],
    ['medium', 5.5, 2],
    ['zero', 1, 3],
  ]);
  expect(widths({ ...lines, data: lines.data.filter(({ count }) => count > 0) })).toEqual([
    ['large', 10, 0],
    ['also large', 10, 1],
    ['medium', 5.5, 2],
  ]);
  expect(
    widths({ ...lines, size: { ...lines.size, scale: { domain: [0, 40], range: [2, 10] } } }),
  ).toEqual([
    ['large', 6, 0],
    ['also large', 6, 1],
    ['medium', 4, 2],
    ['zero', 2, 3],
  ]);
});

it('paints fixed, first-seen categorical, authored domain, and quantitative quantile colors', () => {
  const data = [
    { id: 'one', from: 'A', to: 'B', group: 'west', amount: 0 },
    { id: 'two', from: 'B', to: 'A', group: 'east', amount: 1 },
    { id: 'three', from: 'A', to: 'B', group: 'west', amount: 2 },
    { id: 'four', from: 'A', to: 'B', group: 'east', amount: 100 },
    { id: 'unknown', from: 'B', to: 'A', group: 'east', amount: null },
  ];
  const palette = ['#112233', '#eeeeee'];
  const render = (color: GeoMapLinesLayer['color']) =>
    compileGeoMap(spec({ ...featureEnds, key, data, color }), options);
  const strokes = ({ lineMarks }: ReturnType<typeof render>) =>
    lineMarks.map(({ stroke }) => stroke);
  const [low, high] = palette;
  expect(strokes(render({ value: '#123456' }))).toEqual(data.map(() => '#123456'));
  const defaults = render(channel('group'));
  const [first, second] = defaults.theme.colors.categorical;
  expect(strokes(defaults)).toEqual([first, second, first, second, second]);
  expect(
    strokes(
      render({
        ...channel('group'),
        type: 'ordinal',
        scale: { domain: ['east', 'west'], range: palette },
      }),
    ),
  ).toEqual([high, low, high, low, low]);
  const quantitative = render({ ...measure('amount'), scale: { range: palette } });
  expect(strokes(quantitative)).toEqual([
    low,
    low,
    high,
    high,
    quantitative.theme.colors.mapNoDataFill ?? quantitative.theme.colors.neutral[100],
  ]);
});

it('gives lines their own labels, tooltips, table rows, and generated description', () => {
  const lines = {
    ...featureEnds,
    size: { ...measure('count'), title: 'Passengers', format: ',.1f' },
    color: channel('service'),
    data: [{ from: 'A', to: 'B', count: 1234.5, service: 'Rail', operator: 'Local' }],
  };
  const map = { ...spec(lines), locale: 'de-DE' };
  const layout = compileGeoMap(map, options);
  expect(layout.lineMarks.map(({ aria }) => aria)).toEqual([{ label: 'A to B: 1.234,5' }]);
  expect(layout.a11y).toEqual({
    altText: 'Map showing 2 regions with 1 flow line',
    dataTableFallback: [['A', 'B', '1.234,5', 'Rail']],
    keyboardNavigable: true,
    role: 'img',
  });
  const descriptor = (l: ReturnType<typeof compileGeoMap>) => l.tooltipDescriptors.get('line:A|B');
  expect(descriptor(layout)).toEqual({
    fields: [
      { label: 'Start', value: 'A', role: 'value', source: { field: 'from', channel: 'feature' } },
      { label: 'End', value: 'B', role: 'value', source: { field: 'to', channel: 'feature2' } },
      {
        label: 'Passengers',
        value: '1.234,5',
        role: 'value',
        source: { field: 'count', channel: 'size' },
      },
      {
        label: 'service',
        value: 'Rail',
        role: 'value',
        source: { field: 'service', channel: 'color' },
      },
    ],
  });
  const custom = compileGeoMap(
    { ...map, lines: { ...lines, tooltip: [channel('operator'), lines.size] } },
    options,
  );
  expect(descriptor(custom)).toEqual({
    fields: [
      {
        label: 'operator',
        value: 'Local',
        role: 'value',
        source: { field: 'operator', channel: 'tooltip' },
      },
      {
        label: 'Passengers',
        value: '1.234,5',
        role: 'value',
        source: { field: 'count', channel: 'tooltip' },
      },
    ],
  });
});

it('keeps duplicate endpoint keys stable after an unrelated row is inserted', () => {
  const rows = [
    { from: 'A', to: 'B' },
    { from: 'A', to: 'B' },
  ];
  const keys = (data: GeoMapLinesLayer['data']) =>
    compileGeoMap(spec({ ...featureEnds, data }), options).lineMarks.map(({ key }) => key);
  expect(keys(rows)).toEqual(['A|B', 'A|B#2']);
  expect(keys([{ from: 'B', to: 'A' }, ...rows])).toEqual(['B|A', 'A|B', 'A|B#2']);
});

describe('lines on an identity map with islands in two corners', () => {
  const options = { width: 450, height: 450 };
  it('uses a visible theme color when the categorical palette is empty', () => {
    const lines = {
      ...startEnd,
      curve: 'straight' as const,
      data: [{ x: 20, y: 30, x2: 70, y2: 60, class: 'local' }],
    };
    for (const color of [undefined, { type: 'nominal' as const, field: 'class' }]) {
      const layer = { ...lines, color };
      const invalid = { colors: { categorical: [] } };
      expect(mapCompileErrors({ ...base, theme: invalid, lines: layer }, options)).toEqual([
        '/theme/colors/categorical: colors.categorical needs at least 1 item.',
      ]);
      const warnings: string[] = [];
      const layout = compileGeoMap(
        { ...base, lines: layer },
        {
          ...options,
          theme: invalid,
          onWarn: (message) => warnings.push(message),
        },
      );
      expect(warnings).toEqual([expect.stringContaining('/options/theme/colors/categorical')]);
      expect(layout.lineMarks.map(({ stroke }) => stroke)).toEqual([
        layout.theme.colors.categorical[0],
      ]);

      // The scale helper can still receive an empty palette from a custom resolved base.
      const theme = { ...layout.theme, colors: { ...layout.theme.colors, categorical: [] } };
      expect(resolveLineScales(layer, { theme }).color).toEqual(
        color
          ? {
              kind: 'categorical',
              channel: color,
              categories: ['local'],
              colors: new Map([['local', theme.colors.text]]),
            }
          : { kind: 'fixed', color: theme.colors.text },
      );
    }
  });

  it('gives an empty region encoding no key or description on a lines-only basemap', () => {
    const spec = { ...base, lines: { ...startEnd, data: [{ x: 20, y: 30, x2: 70, y2: 60 }] } };
    const plain = compileGeoMap(spec, options);
    const emptyColor = compileGeoMap(
      {
        ...spec,
        encoding: {
          key: { type: 'nominal', field: 'id' },
          color: { type: 'nominal', field: 'region' },
        },
      },
      options,
    );
    expect(emptyColor.area).toEqual(plain.area);
    expect(emptyColor.lineMarks).toEqual(plain.lineMarks);
    expect(emptyColor.a11y.altText).toBe('Map showing 2 regions with 1 flow line');
    expect(emptyColor.categoricalLegend).toBeNull();
    expect(emptyColor.warnings).toEqual([]);
  });

  it('makes the map keyboard navigable when a flow is its only drawable mark', () => {
    const topology = {
      type: 'Topology',
      objects: {
        regions: { type: 'Point', id: 'pr', coordinates: [-66.5, 18.2] },
        fit: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Point', coordinates: [-123, 48] },
            { type: 'Point', coordinates: [-85, 30] },
          ],
        },
      },
      arcs: [],
    };
    const layout = compileGeoMap(
      {
        ...base,
        geo: {
          features: topology,
          objectKey: 'regions',
          fitObjectKey: 'fit',
          projection: 'albersUsa',
        },
        lines: { ...startEnd, curve: 'straight', data: [{ x: -120, y: 40, x2: -100, y2: 36 }] },
      },
      options,
    );
    expect(layout.features).toEqual([]);
    expect(layout.lineMarks.map(({ key }) => key)).toEqual(['-120,40|-100,36']);
    expect(layout.a11y.keyboardNavigable).toBe(true);
  });

  it('falls back to start|end keys for missing, null and unstringifiable authored key cells', () => {
    const lines = {
      ...startEnd,
      key: { type: 'nominal' as const, field: 'id' },
      color: { type: 'nominal' as const, field: 'group' },
      tooltip: { type: 'nominal' as const, field: 'group' },
      data: [
        { id: null, x: 20, y: 30, x2: 70, y2: 60 },
        { x: 20, y: 30, x2: 70, y2: 60 },
        { id: { toString: null }, group: { toString: null }, x: 20, y: 30, x2: 70, y2: 60 },
      ],
    };
    const layout = compileGeoMap({ ...base, lines }, options);
    expect(layout.lineMarks.map(({ key, stroke }) => [key, stroke])).toEqual(
      ['20,30|70,60', '20,30|70,60#2', '20,30|70,60#3'].map((key) => [
        key,
        layout.theme.colors.categorical[0],
      ]),
    );
    expect([...layout.tooltipDescriptors.values()]).toEqual([
      { fields: [] },
      { fields: [] },
      { fields: [] },
    ]);
    expect(layout.warnings).toEqual([]);
  });

  it('assigns unique authored keys when a user key already contains a duplicate suffix', () => {
    const lines: GeoMapLinesLayer = {
      ...startEnd,
      key: { type: 'nominal', field: 'route' },
      curve: 'straight',
      data: ['route', 'route', 'route#2', 'route'].map((route) => ({
        route,
        x: 20,
        y: 30,
        x2: 70,
        y2: 60,
      })),
    };
    const layout = compileGeoMap({ ...base, lines }, options);
    expect(layout.lineMarks.map(({ key }) => key)).toEqual([
      'route',
      'route#2',
      'route#2#2',
      'route#3',
    ]);
    expect([...layout.tooltipDescriptors.keys()]).toEqual([
      'line:route',
      'line:route#2',
      'line:route#2#2',
      'line:route#3',
    ]);
  });

  it('carries static flow lines through map playback frames', () => {
    const spec: GeoMapSpec = {
      ...base,
      data: [
        { id: 'top-right', population: 4, year: 2020 },
        { id: 'top-right', population: 8, year: 2022 },
      ],
      encoding: {
        key: { type: 'nominal', field: 'id' },
        color: field('population'),
        time: { type: 'ordinal', field: 'year' },
      },
      lines: { ...startEnd, curve: 'straight', data: [{ x: 20, y: 30, x2: 70, y2: 60 }] },
    };
    const first = compileGeoMap(spec, { ...options, playbackT: 0 });
    const last = compileGeoMap(spec, options);
    expect(first.features.find(({ id }) => id === 'top-right')?.data?.population).toBe(4);
    expect(last.features.find(({ id }) => id === 'top-right')?.data?.population).toBe(8);
    expect(first.lineMarks.map(({ key, curve }) => [key, curve])).toEqual([
      ['20,30|70,60', 'straight'],
    ]);
    expect(first.lineMarks).toEqual(last.lineMarks);
  });

  it('rejects a non-array nominal color domain instead of throwing', () => {
    const errors = [5, {}].map((domain) =>
      mapCompileErrors(
        {
          ...base,
          lines: {
            ...startEnd,
            color: { type: 'nominal', field: 'g', scale: { domain } } as never,
            data: [{ x: 20, y: 30, x2: 70, y2: 60, g: 'x' }],
          },
        },
        options,
      ),
    );
    expect(errors).toEqual([
      ['Expected array at /lines/color/scale/domain, got 5'],
      ['Expected array at /lines/color/scale/domain, got an object'],
    ]);
  });
});
