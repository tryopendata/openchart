/** Authored chart guides, their reserved space and their independence from mark scales. */

import type { ChartLayout } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const view = { width: 680, height: 420 };
const data = [
  { k: 'A', v: 2, panel: 'West' },
  { k: 'B', v: 8, panel: 'East' },
];
const color = { field: 'k', type: 'nominal', scale: { range: ['#187abc', '#fa6400'] } };
const size = { field: 'v', type: 'quantitative', scale: { domain: [2, 8], range: [4, 24] } };
const encoding = {
  x: { field: 'k', type: 'ordinal' },
  y: { field: 'v', type: 'quantitative' },
  color,
  size,
};
const bubbles = { mark: 'point', data, encoding };
const swatches = [
  ['A', '#187abc'],
  ['B', '#fa6400'],
];
const circles = [
  ['8', 24],
  ['2', 4],
];

function keys(layout: ChartLayout) {
  return layout.legends.map((key) => {
    if (key.type === 'size') return key.circles.map((c) => [c.label, c.radius]);
    if ('entries' in key) return key.entries.map((e) => [e.label, e.color]);
    return key.type;
  });
}

function expectBubbles(layout: ChartLayout) {
  expect(layout.marks.filter((m) => m.type === 'point').map((m) => [m.fill, m.r])).toEqual([
    ['#187abc', 4],
    ['#fa6400', 24],
  ]);
}

it('keeps both scales when the figure hides explicitly requested keys', () => {
  const spec = {
    ...bubbles,
    encoding: {
      ...encoding,
      color: { ...color, legend: { show: true } },
      size: { ...size, legend: { show: true } },
    },
  };
  expect(keys(compileChart(spec, view))).toEqual([swatches, circles]);
  const hidden = compileChart({ ...spec, legend: { show: false } }, view);
  expect(hidden.legends).toEqual([]);
  expectBubbles(hidden);
});

it('reserves only the enabled key across compact and wide frames', () => {
  const spec = { ...bubbles, encoding: { ...encoding, color: { ...color, legend: null } } };
  const before = structuredClone(spec);
  for (const axisTick of [12, 14]) {
    for (const width of [330, 360, 680]) {
      const options = { ...view, width, theme: { fonts: { sizes: { axisTick } } } };
      const automatic = compileChart(spec, options);
      expect(keys(automatic)).toEqual(width === 680 ? [circles] : []);
      const enabled = compileChart({ ...spec, legend: { show: true } }, options);
      expect(keys(enabled)).toEqual([circles]);
      expectBubbles(enabled);
      const key = enabled.legends[0];
      expect(key.bounds.x).toBeGreaterThan(enabled.area.x + enabled.area.width);
      expect(key.bounds.x + key.bounds.width).toBeLessThanOrEqual(width);
      const noSize = compileChart({ ...spec, legend: { show: false } }, options);
      expect(noSize.area.width).toBeGreaterThan(enabled.area.width);
      expect(noSize.area.y).toBeCloseTo(enabled.area.y);
    }
  }
  expect(spec).toEqual(before);
});

it('opts into a compact size key only when the size channel or figure asks for it', () => {
  const compact = { ...view, width: 330 };
  const chart = {
    ...bubbles,
    encoding: { ...encoding, color: { ...color, legend: { show: true } } },
  };
  expect(keys(compileChart(chart, compact))).toEqual([swatches]);
  const requested = {
    ...chart,
    encoding: { ...chart.encoding, size: { ...size, legend: { show: true } } },
  };
  expect(keys(compileChart(requested, compact))).toEqual([swatches, circles]);
});

it('places an explicit size key above a bottom-right color key in a compact sparkline', () => {
  const spec = {
    ...bubbles,
    display: 'sparkline',
    encoding: {
      ...encoding,
      color: { ...color, legend: { position: 'bottom-right' } },
      size: { ...size, legend: { show: true, position: 'right' } },
    },
  };
  const layout = compileChart(spec, { ...view, width: 360 });
  expect(keys(layout)).toEqual([swatches, circles]);
  const [category, magnitude] = layout.legends;
  expect([category.position, magnitude.position]).toEqual(['bottom-right', 'right']);
  expect(magnitude.bounds.x).toBeGreaterThan(layout.area.x + layout.area.width);
  expect(magnitude.bounds.x + magnitude.bounds.width).toBeLessThanOrEqual(360);
  expect(magnitude.bounds.y + magnitude.bounds.height).toBeLessThanOrEqual(category.bounds.y);
});

it('keeps a continuous bottom key when only size is off and preserves the ramp when color is off', () => {
  const ramp = { field: 'v', type: 'quantitative', scale: { range: ['#ffffff', '#008800'] } };
  const chart = { ...bubbles, legend: { show: true } };
  const colorOnly = compileChart(
    {
      ...chart,
      encoding: {
        ...encoding,
        color: { ...ramp, legend: { position: 'bottom' } },
        size: { ...size, legend: { show: false } },
      },
    },
    view,
  );
  expect(colorOnly.legends.map((key) => [key.type, key.position])).toEqual([
    ['continuous', 'bottom'],
  ]);
  const sizeOnly = compileChart(
    {
      ...chart,
      encoding: { ...encoding, color: { ...ramp, legend: null } },
    },
    view,
  );
  expect(keys(sizeOnly)).toEqual([circles]);
  for (const layout of [colorOnly, sizeOnly]) {
    expect(layout.marks.filter((m) => m.type === 'point').map((m) => [m.fill, m.r])).toEqual([
      ['rgb(255, 255, 255)', 4],
      ['rgb(0, 136, 0)', 24],
    ]);
  }
});

it('carries a hidden inherited color key and the shared size scale into a faceted layer', () => {
  const spec = {
    data,
    legend: { show: true },
    encoding: {
      ...encoding,
      color: { ...color, legend: null },
      column: { field: 'panel', type: 'nominal' },
    },
    layer: [{ layer: [{ mark: 'point' }] }],
  };
  const layout = compileChart(spec, view);
  expect(keys(layout)).toEqual([circles]);
  // Facet panels are ordered East, West.
  expect(layout.marks.filter((m) => m.type === 'point').map((m) => [m.fill, m.r])).toEqual([
    ['#fa6400', 24],
    ['#187abc', 4],
  ]);
});

it.each([
  ['size', { ...size, legend: { position: 'bottom' } }, 'position', 'right'],
  ['size', { ...size, legend: { position: '' } }, 'position', 'encoding.size.legend.position'],
  ['size', { ...size, legend: { offset: { dx: 6 } } }, 'offset', 'Remove'],
  ['color', { ...color, legend: { orient: 'left' } }, 'orient', 'legend.position'],
  ['color', { ...color, legend: { position: 'top-left' } }, 'position', 'top'],
  ['color', { field: 'v', legend: { position: 'right' } }, 'position', 'bottom'],
  ['x', { ...encoding.x, legend: { position: 'inline' } }, 'position', 'color'],
] as const)('rejects unrenderable %s placement %j', (name, channel, property, repair) => {
  const spec = { ...bubbles, encoding: { ...encoding, [name]: channel } };
  const path = `/encoding/${name}/legend/${property}`;
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({
      path,
      code: 'INVALID_VALUE',
      suggestion: expect.stringContaining(repair),
    }),
  ]);
  expect(() => compileChart(spec, view)).toThrow(path);
});

it('names the inherited color placement that disagrees with the figure', () => {
  const spec = {
    data,
    legend: { position: 'top' },
    layer: [
      {
        encoding: { ...encoding, color: { ...color, legend: { position: 'bottom' } } },
        layer: [{ mark: 'point' }, { mark: 'point' }],
      },
    ],
  };
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({
      path: '/layer/0/encoding/color/legend/position',
      suggestion: expect.stringContaining('legend.position'),
    }),
  ]);
  expect(validateSpec({ ...spec, legend: { position: 'bottom' } }).errors).toEqual([]);
});

it('rejects only the conflicting second color position in a shared layer', () => {
  const spec = {
    data,
    encoding,
    layer: ['right', 'top'].map((position) => ({
      mark: 'point',
      encoding: { color: { ...color, legend: { position } } },
    })),
  };
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual([
    '/layer/1/encoding/color/legend/position',
  ]);
});

it('reports a malformed show and an impossible placement independently', () => {
  const spec = {
    ...bubbles,
    encoding: { ...encoding, size: { ...size, legend: { show: 1, position: 'top' } } },
  };
  expect(validateSpec(spec).errors.map(({ code, path }) => [code, path])).toEqual([
    ['INVALID_VALUE', '/encoding/size/legend/position'],
    ['INVALID_TYPE', '/encoding/size/legend/show'],
  ]);
});

it('reports conflicting placement at the authored channel offset', () => {
  const spec = {
    ...bubbles,
    legend: { offset: { dx: 4 } },
    encoding: { ...encoding, color: { ...color, legend: { offset: { dx: 2 } } } },
  };
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(['/encoding/color/legend/offset']);
  expect(validateSpec({ ...spec, legend: { offset: { dx: 2, dy: 0 } } }).errors).toEqual([]);
});
