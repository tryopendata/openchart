/**
 * Color fields beyond the core set in color-values.test.ts: every spec kind's
 * painted colors, light/dark pairs, gradients, conditions, nested specs, and
 * the inputs the color check must leave alone.
 */

import type { LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileGraph, compileLayer, compileTable } from '../../../index';
import { validateSpec } from '../../validate';

const rows = [
  { cat: 'A', val: 1 },
  { cat: 'B', val: 2 },
];

const position = {
  x: { field: 'cat', type: 'nominal' },
  y: { field: 'val', type: 'quantitative' },
};

const barChart = (extra: Record<string, unknown> = {}) => ({
  mark: { type: 'bar' },
  data: rows,
  encoding: position,
  ...extra,
});

const lineChart = (extra: Record<string, unknown> = {}) => ({
  mark: { type: 'line' },
  data: [
    { year: '2020', val: 1, series: 'A' },
    { year: '2021', val: 2, series: 'A' },
  ],
  encoding: {
    x: { field: 'year', type: 'temporal' },
    y: { field: 'val', type: 'quantitative' },
    color: { field: 'series', type: 'nominal' },
  },
  ...extra,
});

const sankey = (color: string) => ({
  type: 'sankey',
  data: [
    { from: 'A', to: 'C', amount: 10 },
    { from: 'B', to: 'C', amount: 20 },
  ],
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative' },
    color: { field: 'from', type: 'nominal', scale: { range: ['#111111', color] } },
  },
});

const race = (color: Record<string, unknown>) => ({
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2023, country: 'France', gdp: 3052 },
    { year: 2024, country: 'France', gdp: 3160 },
  ],
  encoding: {
    time: { field: 'year', type: 'temporal' },
    key: { field: 'country' },
    value: { field: 'gdp' },
    color,
  },
});

const geo = {
  projection: 'identity',
  features: {
    type: 'Topology',
    objects: {
      regions: {
        type: 'GeometryCollection',
        geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
      },
    },
    arcs: [
      [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 0],
      ],
    ],
  },
};

const geoMapWithPoints = (color: string, pointRow: Record<string, unknown> = {}) => ({
  type: 'map',
  geo,
  data: [],
  encoding: {},
  points: {
    data: [{ id: 'p', x: 25, y: 25, group: 'g', ...pointRow }],
    longitude: { field: 'x', type: 'quantitative' },
    latitude: { field: 'y', type: 'quantitative' },
    color: { field: 'group', type: 'nominal', scale: { range: [color] } },
  },
});

/** A spec builder that is valid with `color` at `path`. */
type ColorCase = { name: string; path: string; build: (color: string) => unknown };

const cases: ColorCase[] = [
  {
    name: 'graph nodeColor scale range',
    path: '/encoding/nodeColor/scale/range/0',
    build: (color) => ({
      type: 'graph',
      nodes: [
        { id: 'a', group: 'x' },
        { id: 'b', group: 'y' },
      ],
      edges: [{ source: 'a', target: 'b', kind: 'k' }],
      encoding: { nodeColor: { field: 'group', type: 'nominal', scale: { range: [color] } } },
    }),
  },
  {
    name: 'graph edgeColor scale range',
    path: '/encoding/edgeColor/scale/range/0',
    build: (color) => ({
      type: 'graph',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b', kind: 'k' }],
      encoding: { edgeColor: { field: 'kind', type: 'nominal', scale: { range: [color] } } },
    }),
  },
  {
    name: 'table sparkline color',
    path: '/columns/1/sparkline/color',
    build: (color) => ({
      type: 'table',
      data: [{ name: 'A', trend: [1, 2, 3] }],
      columns: [{ key: 'name' }, { key: 'trend', sparkline: { valuesField: 'trend', color } }],
    }),
  },
  {
    name: 'sankey color scale range',
    path: '/encoding/color/scale/range/1',
    build: sankey,
  },
  {
    name: 'race constant color',
    path: '/encoding/color/value',
    build: (color) => race({ value: color }),
  },
  {
    name: 'race color scale range',
    path: '/encoding/color/scale/range/0',
    build: (color) => race({ field: 'country', scale: { range: [color] } }),
  },
  {
    name: 'tile map category colors',
    path: '/colors/high',
    build: (color) => ({
      type: 'tilemap',
      data: { CA: 'high', TX: 'low' },
      colors: { high: color, low: '#222222' },
    }),
  },
  {
    name: 'geo map points color range',
    path: '/points/color/scale/range/0',
    build: (color) => geoMapWithPoints(color),
  },
  {
    name: 'graph seed node style',
    path: '/seedNode/style/stroke',
    build: (color) => ({
      type: 'graph',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b' }],
      seedNode: { id: 'a', style: { stroke: color } },
    }),
  },
  {
    name: 'gradient stop in mark.fill',
    path: '/mark/fill/stops/1/color',
    build: (color) =>
      barChart({
        mark: {
          type: 'bar',
          fill: {
            gradient: 'linear',
            stops: [
              { offset: 0, color: '#111111' },
              { offset: 1, color },
            ],
          },
        },
      }),
  },
  {
    name: 'single color condition value',
    path: '/encoding/color/condition/value',
    build: (color) =>
      barChart({
        encoding: {
          ...position,
          color: { condition: { test: { field: 'val', gt: 1 }, value: color }, value: '#cccccc' },
        },
      }),
  },
  {
    name: 'second of several color conditions',
    path: '/encoding/color/condition/1/value',
    build: (color) =>
      barChart({
        encoding: {
          ...position,
          color: {
            condition: [
              { test: { field: 'val', gt: 1 }, value: '#111111' },
              { test: { field: 'val', gt: 0 }, value: color },
            ],
            value: '#cccccc',
          },
        },
      }),
  },
  {
    name: 'axis label color',
    path: '/encoding/y/axis/labelColor',
    build: (color) =>
      barChart({ encoding: { ...position, y: { ...position.y, axis: { labelColor: color } } } }),
  },
  {
    name: 'text annotation background plate',
    path: '/annotations/0/background',
    build: (color) =>
      barChart({ annotations: [{ type: 'text', x: 'A', y: 1, text: 'Note', background: color }] }),
  },
  {
    name: 'text annotation dot stroke',
    path: '/annotations/0/dot/stroke',
    build: (color) =>
      barChart({
        annotations: [{ type: 'text', x: 'A', y: 1, text: 'Note', dot: { stroke: color } }],
      }),
  },
  {
    name: 'value label color',
    path: '/labels/color',
    build: (color) => barChart({ labels: { color } }),
  },
  {
    name: 'endpoint label marker fill',
    path: '/endpointLabels/markerStyle/fill',
    build: (color) => lineChart({ endpointLabels: { markerStyle: { fill: color } } }),
  },
  {
    name: 'responsive override chrome color',
    path: '/overrides/compact/chrome/title/style/color',
    build: (color) =>
      barChart({ overrides: { compact: { chrome: { title: { text: 'T', style: { color } } } } } }),
  },
  {
    name: 'mark in a nested layer',
    path: '/layer/0/layer/0/mark/stroke',
    build: (color) => ({
      data: rows,
      layer: [{ layer: [{ mark: { type: 'bar', stroke: color }, encoding: position }] }],
    }),
  },
  {
    name: 'theme light half of a light/dark pair',
    path: '/theme/colors/categorical/0/light',
    build: (color) =>
      barChart({ theme: { colors: { categorical: [{ light: color, dark: '#eeeeee' }] } } }),
  },
  {
    name: 'theme sequential ramp stop',
    path: '/theme/colors/sequential/brand/1',
    build: (color) =>
      barChart({ theme: { colors: { sequential: { brand: ['#ffffff', color] } } } }),
  },
  {
    name: 'theme chrome title color',
    path: '/theme/chrome/title/color',
    build: (color) => barChart({ theme: { chrome: { title: { color } } } }),
  },
  {
    name: 'theme rule color',
    path: '/theme/rule/color',
    build: (color) => barChart({ theme: { rule: { color } } }),
  },
  {
    name: 'table inline bar color',
    path: '/columns/1/bar/color',
    build: (color) => ({
      type: 'table',
      data: rows,
      columns: [{ key: 'cat' }, { key: 'val', bar: { color } }],
    }),
  },
  {
    name: 'table heatmap palette stop',
    path: '/columns/1/heatmap/palette/1',
    build: (color) => ({
      type: 'table',
      data: rows,
      columns: [{ key: 'cat' }, { key: 'val', heatmap: { palette: ['#ffffff', color] } }],
    }),
  },
];

function invalidValuePaths(spec: unknown): string[] {
  return validateSpec(spec)
    .errors.filter((error) => error.code === 'INVALID_VALUE')
    .map((error) => error.path);
}

describe('color values across spec kinds', () => {
  it.each(cases)('$name is valid with a plain color', ({ build }) => {
    expect(validateSpec(build('oklch(0.5 0.1 240)')).errors).toEqual([]);
  });

  it.each(cases)('$name rejects an injected color at its pointer', ({ build, path }) => {
    expect(invalidValuePaths(build('red;position:fixed'))).toEqual([path]);
  });

  it.each(['url(x)', 'Url(x)', 'uRl (x)'])('matches %s regardless of case', (color) => {
    expect(invalidValuePaths(barChart({ mark: { type: 'bar', fill: color } }))).toEqual([
      '/mark/fill',
    ]);
  });
});

describe('inputs the color check leaves alone', () => {
  it('lets the type checks report a non-string color without a second error', () => {
    const spec = barChart({ mark: { type: 'bar', fill: 42 } });
    const colorErrors = validateSpec(spec).errors.filter((error) =>
      error.message.includes('CSS declarations'),
    );
    expect(colorErrors).toEqual([]);
  });

  it('accepts an empty color string', () => {
    expect(invalidValuePaths(barChart({ mark: { type: 'bar', fill: '' } }))).toEqual([]);
  });

  it('checks only the strings in a mixed-type range', () => {
    const spec = barChart({
      encoding: {
        ...position,
        color: { field: 'cat', type: 'nominal', scale: { range: [3, 'url(x)', null] } },
      },
    });
    expect(invalidValuePaths(spec)).toEqual(['/encoding/color/scale/range/1']);
  });

  it('never reads data rows, even fields named like paint keys', () => {
    const spec = barChart({
      data: [{ cat: 'A', val: 1, color: 'url(x)', fill: 'red;x:y', background: '@import x' }],
    });
    expect(validateSpec(spec).errors).toEqual([]);
  });

  it('never reads graph node and edge fields, which the renderer does not paint', () => {
    const spec = {
      type: 'graph',
      nodes: [
        { id: 'a', color: 'url(x)', fill: 'red;x:y' },
        { id: 'b', stroke: '<b>' },
      ],
      edges: [{ source: 'a', target: 'b', color: 'url(x)' }],
    };
    expect(validateSpec(spec).errors).toEqual([]);
  });

  it('never reads geo map point rows, which sit beside the point channels', () => {
    expect(validateSpec(geoMapWithPoints('#1b7fa3', { color: 'url(x)' })).errors).toEqual([]);
  });

  it('leaves the default sequential ramp name alone', () => {
    const spec = barChart({
      theme: { colors: { sequential: { 'a@b': ['#fff', '#000'] }, defaultSequential: 'a@b' } },
    });
    expect(invalidValuePaths(spec)).toEqual([]);
  });
});

describe('error wording', () => {
  it('names the field and gives a color suggestion', () => {
    const [error] = validateSpec(
      barChart({ theme: { colors: { categorical: ['url(x)'] } } }),
    ).errors;
    expect(error).toEqual({
      code: 'INVALID_VALUE',
      path: '/theme/colors/categorical/0',
      message:
        'theme.colors.categorical[0] "url(x)" is not allowed: colors may not contain CSS declarations or resource references.',
      suggestion: 'Use a color such as "#1b7fa3", "rgb(27 127 163)" or a named color.',
    });
  });

  it('gives a font stack suggestion for theme fonts', () => {
    const [error] = validateSpec(barChart({ theme: { fonts: { mono: 'a;b' } } })).errors;
    expect(error).toEqual({
      code: 'INVALID_VALUE',
      path: '/theme/fonts/mono',
      message:
        'theme.fonts.mono "a;b" is not allowed: font stacks may not contain CSS declarations or resource references.',
      suggestion: 'Use a font stack such as "Inter, system-ui, sans-serif".',
    });
  });

  it('names the scheme of a rejected image URL', () => {
    const spec = {
      type: 'table',
      data: [{ logo: 'data:text/html,x' }],
      columns: [{ key: 'logo', image: {} }],
    };
    expect(validateSpec(spec).errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/data/0/logo',
        message:
          'data[0].logo is not an allowed image URL: image cells accept http, https, data:image or relative URLs.',
        suggestion: 'Replace the data: URL with an https URL, a data:image URL or a relative path.',
      },
    ]);
  });
});

describe('compile paths', () => {
  const options = { width: 600, height: 400 };
  const refused = 'colors may not contain CSS declarations or resource references.';

  it('compileChart refuses an injected mark fill', () => {
    expect(() =>
      compileChart(barChart({ mark: { type: 'bar', fill: 'red;x:y' } }), options),
    ).toThrow(
      new Error(`Invalid spec:\n/mark/fill: mark.fill "red;x:y" is not allowed: ${refused}`),
    );
  });

  it('compileLayer refuses an injected color in a child', () => {
    const spec = {
      data: rows,
      layer: [{ mark: { type: 'bar', stroke: 'url(x)' }, encoding: position }],
    } as unknown as LayerSpec;
    expect(() => compileLayer(spec, options)).toThrow(
      new Error(
        `Invalid spec:\n/layer/0/mark/stroke: layer[0].mark.stroke "url(x)" is not allowed: ${refused}`,
      ),
    );
  });

  it('compileTable refuses a script image URL', () => {
    const spec = {
      type: 'table',
      data: [{ logo: 'javascript:alert(1)' }],
      columns: [{ key: 'logo', image: {} }],
    };
    expect(() => compileTable(spec, options)).toThrow(
      new Error(
        'Invalid spec:\n/data/0/logo: data[0].logo is not an allowed image URL: image cells accept http, https, data:image or relative URLs.',
      ),
    );
  });

  it('compileGraph refuses an injected node override', () => {
    const spec = {
      type: 'graph',
      nodes: [{ id: 'a' }],
      edges: [],
      nodeOverrides: { a: { fill: '<b>' } },
    };
    expect(() => compileGraph(spec, options)).toThrow(
      new Error(
        `Invalid spec:\n/nodeOverrides/a/fill: nodeOverrides.a.fill "<b>" is not allowed: ${refused}`,
      ),
    );
  });
});

describe('same-document paint references', () => {
  const fill = (value: string) => ({
    mark: { type: 'area', fill: value },
    data: [
      { x: 1, y: 2 },
      { x: 2, y: 3 },
    ],
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  });

  it.each([
    'url(#area-gradient)',
    "url('#area-gradient')",
    'url( "#g_1" )',
  ])('accepts %s, which fetches nothing', (value) => {
    expect(validateSpec(fill(value)).errors).toEqual([]);
  });

  it.each([
    'url(https://example.com/x)',
    'url(#a) url(https://example.com/x)',
    'url(#a);position:fixed',
    'url(other.svg#a)',
    'url(#a b)',
  ])('still rejects %s', (value) => {
    expect(validateSpec(fill(value)).errors).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path: '/mark/fill' }),
    ]);
  });
});

describe('theme numbers written into CSS text', () => {
  const themed = (theme: Record<string, unknown>) => ({
    mark: 'bar',
    data: rows,
    encoding: position,
    theme,
  });

  it('rejects a string borderRadius that would close the style rule', () => {
    expect(
      validateSpec(themed({ borderRadius: '0;}*{background:url(https://evil.example/x)}' })).errors,
    ).toEqual([expect.objectContaining({ code: 'INVALID_VALUE', path: '/theme/borderRadius' })]);
  });

  it('rejects a string chrome font size', () => {
    expect(validateSpec(themed({ chrome: { title: { fontSize: '1;}x{y:z' } } })).errors).toEqual([
      expect.objectContaining({ code: 'INVALID_VALUE', path: '/theme/chrome/title/fontSize' }),
    ]);
  });

  it('rejects non-finite fonts.sizes and spacing values', () => {
    const errors = validateSpec(
      themed({ fonts: { sizes: { axisTick: '14px' } }, spacing: { padding: Number.NaN } }),
    ).errors;
    expect(errors.map((e) => e.path)).toEqual([
      '/theme/fonts/sizes/axisTick',
      '/theme/spacing/padding',
    ]);
  });

  it('accepts numeric sizes, weights and spacing', () => {
    expect(
      validateSpec(
        themed({
          borderRadius: 4,
          chrome: { title: { fontSize: 22, fontWeight: 700 } },
          fonts: { sizes: { axisTick: 14 } },
          spacing: { padding: 12, chromeGap: 8 },
        }),
      ).errors,
    ).toEqual([]);
  });
});
