/** Opacity and label ink across annotation, theme and publisher paint sources. */
import { type ChartSpec, type RangeAnnotation, resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { layoutAnnotations } from './annotations.test-support';

it('preserves authored opacity for reference lines and text', () => {
  const spec: ChartSpec = {
    mark: 'line',
    data: [
      { x: 'A', y: 2 },
      { x: 'B', y: 4 },
    ],
    encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
    annotations: [
      { type: 'refline', y: 2, label: 'Rule', opacity: 0.5 },
      { type: 'text', x: 'A', y: 2, text: 'Text', opacity: 0.5 },
    ],
  };
  expect(
    compileChart(spec, { width: 600, height: 400 }).annotations.map(({ type, opacity }) => ({
      type,
      opacity,
    })),
  ).toEqual([
    { type: 'refline', opacity: 0.5 },
    { type: 'text', opacity: 0.5 },
  ]);
});

it('leaves omitted text and refline opacity undefined and applies the neutral band tint', () => {
  const spec: ChartSpec = {
    mark: 'line',
    data: [
      { x: 'A', y: 2 },
      { x: 'B', y: 4 },
    ],
    encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
    annotations: [
      { type: 'refline', y: 2, label: 'Rule' },
      { type: 'text', x: 'A', y: 2, text: 'Text' },
      { type: 'range', y1: 2, y2: 4 },
    ],
  };
  expect(
    compileChart(spec, { width: 600, height: 400 }).annotations.map(({ type, opacity }) => ({
      type,
      opacity,
    })),
  ).toEqual([
    { type: 'refline', opacity: undefined },
    { type: 'text', opacity: undefined },
    { type: 'range', opacity: 0.065 },
  ]);
});

const chart: ChartSpec = {
  mark: 'line',
  data: [
    { date: '2004-01-01', rate: 4 },
    { date: '2024-01-01', rate: 6 },
  ],
  encoding: {
    x: { field: 'date', type: 'temporal' },
    y: { field: 'rate', type: 'quantitative', scale: { domain: [0, 12] } },
  },
};
const band: RangeAnnotation = {
  type: 'range',
  x1: '2007-12-01',
  x2: '2014-12-01',
  label: 'Great Recession',
};
const size = { width: 760, height: 440 };

it('picks neutral opacity from the resolved ink even when the mode flag differs', () => {
  const { colors } = resolveTheme();
  const [lightInk] = layoutAnnotations([band], {
    isDark: false,
    colors: { ...colors, annotationRangeFill: '#fafafa' },
  });
  const [darkInk] = layoutAnnotations([band], { isDark: true, colors });
  expect([lightInk, darkInk]).toMatchObject([
    { fill: '#fafafa', opacity: 0.1 },
    { fill: '#09090b', opacity: 0.065 },
  ]);
});

it.each([
  [false, {}, '#09090b', 0.065, '#52525b'],
  [true, {}, '#fafafa', 0.1, '#9ca3af'],
  [false, { background: '#111111' }, '#fafafa', 0.1, '#9ca3af'],
  [false, { annotationRangeFill: '#0066a7' }, '#0066a7', 0.1, '#154362'],
  [true, { annotationRangeFill: { light: '#0066a7', dark: '#99ccff' } }, '#99ccff', 0.1, '#b8d1eb'],
  [false, { annotationRangeFill: '#0066a74d' }, '#0066a74d', 1, '#154362'],
] as const)('sets the wide band and horizontal label in dark mode %s with colors %j', (darkMode, colors, fill, opacity, ink) => {
  const { annotations } = compileChart(
    {
      ...chart,
      theme: { colors },
      annotations: [band, { type: 'range', y1: 1, y2: 3, label: 'Target' }],
    },
    { ...size, darkMode },
  );
  expect(annotations.map((a) => a.label?.text)).toEqual(['Great Recession', 'Target']);
  for (const { rect, label, ...paint } of annotations) {
    expect(paint).toMatchObject({ fill, opacity, stroke: undefined });
    expect(label).toMatchObject({
      x: expect.closeTo(rect!.x + 6),
      y: expect.closeTo(rect!.y + 16),
      visible: true,
      style: { textAnchor: 'start', fontSize: 12, fontWeight: 500, fill: ink },
    });
    expect(label!.connector).toBeUndefined();
  }
});

it.each([
  [{ fill: '#0066a7' }, '#0066a7', 0.1, '#154362'],
  [{ fill: 'rgba(0, 102, 167, 0.3)' }, 'rgba(0, 102, 167, 0.3)', 1, '#154362'],
  [{ fill: '#0066a74d' }, '#0066a74d', 1, '#154362'],
  [{ fill: 'hsla(200, 100%, 50%, 0.5)' }, 'hsla(200, 100%, 50%, 0.5)', 1, '#15628a'],
  [{ fill: 'rgb(0 102 167 / 30%)' }, 'rgb(0 102 167 / 30%)', 1, '#154362'],
  [{ fill: '#0066a700' }, '#0066a700', 1, '#154362'],
  [{ fill: 'rgba(0, 102, 167, 0)' }, 'rgba(0, 102, 167, 0)', 1, '#154362'],
  [{ fill: 'oklch(0.5 0.1 240 / 100%)' }, 'oklch(0.5 0.1 240 / 100%)', 0.1, '#27272a'],
  [{ fill: 'oklch(0.5 0.1 240 / 1)' }, 'oklch(0.5 0.1 240 / 1)', 0.1, '#27272a'],
  [{ fill: 'oklch(0.5 0.1 240 / 40%)' }, 'oklch(0.5 0.1 240 / 40%)', 1, '#27272a'],
  [{ fill: 'transparent' }, 'transparent', 1, '#27272a'],
  [{ fill: '#0066a74d', opacity: 0.25 }, '#0066a74d', 0.25, '#154362'],
  [{ opacity: 0 }, '#09090b', 0, '#52525b'],
  [{ fill: '' }, '#09090b', 0.065, '#52525b'],
] as const)('honors band paint %j without fading translucent fills twice', (paint, fill, opacity, ink) => {
  const { annotations } = compileChart({ ...chart, annotations: [{ ...band, ...paint }] }, size);
  expect(annotations).toMatchObject([
    { type: 'range', fill, opacity, label: { text: band.label, style: { fill: ink } } },
  ]);
});

it('uses publisher paint in every facet and lets explicit band ink override it', () => {
  const { facet } = compileChart(
    {
      ...chart,
      data: ['A', 'B'].flatMap((panel) => chart.data.map((row) => ({ ...row, panel }))),
      encoding: { ...chart.encoding, facet: { field: 'panel', type: 'nominal', columns: 2 } },
      annotations: [band, { type: 'range', y1: 1, y2: 3, fill: '#0066a7', label: 'Target' }],
    },
    { ...size, hostTheme: { '--oc-annotation-range-fill': '#09090b' } },
  );
  const expected = [
    { fill: '#09090b', opacity: 0.1, label: { text: band.label, style: { fill: '#1a1a1c' } } },
    { fill: '#0066a7', opacity: 0.1, label: { text: 'Target', style: { fill: '#154362' } } },
  ];
  expect(facet!.panels.map((panel) => panel.annotations)).toMatchObject([expected, expected]);
});

it.each([
  [{ fill: 3 }, 'Expected string at /annotations/0/fill, got 3'],
  [{ opacity: '' }, 'Expected number at /annotations/0/opacity, got ""'],
  [{ labelAnchor: 'north' }, 'Invalid value "north" at /annotations/0/labelAnchor'],
] as const)('rejects malformed range fields %j before resolution', (invalid, message) => {
  expect(() => compileChart({ ...chart, annotations: [{ ...band, ...invalid }] }, size)).toThrow(
    message,
  );
});
