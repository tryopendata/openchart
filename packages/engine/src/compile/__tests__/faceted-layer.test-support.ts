import type {
  ChartLayout,
  LayerSpec,
  LineMark,
  Mark,
  PointMark,
  RectMark,
} from '@opendata-ai/openchart-core';
import { expect } from 'vitest';
import { compileLayer } from '../../compile';

export const SIZE = { width: 660, height: 420 };
export const q = (field: string) => ({ field, type: 'quantitative' as const });
export const n = (field: string) => ({ field, type: 'nominal' as const });

/** Two regions with different ranges, so a mark drawn in the wrong panel lands elsewhere. */
export const ROWS = [
  { region: 'North', x: 0, v: 2 },
  { region: 'North', x: 10, v: 8 },
  { region: 'South', x: 0, v: 40 },
  { region: 'South', x: 10, v: 20 },
];

export const lineAndPoints = (extra: object = {}): LayerSpec =>
  ({
    data: ROWS,
    encoding: { x: q('x'), y: q('v'), facet: n('region') },
    layer: [{ mark: 'line' }, { mark: 'point' }],
    ...extra,
  }) as unknown as LayerSpec;

export const compile = (spec: LayerSpec, options: object = {}) =>
  compileLayer(spec, { ...SIZE, onWarn: () => {}, ...options });

export const panels = (layout: ChartLayout) => layout.facet!.panels;
export const panel = (layout: ChartLayout, key: string) =>
  panels(layout).find((candidate) => candidate.key === key)!;
const ofType =
  <T extends Mark>(type: T['type']) =>
  (marks: Mark[]) =>
    marks.filter((mark): mark is T => mark.type === type);
export const lines = ofType<LineMark>('line');
export const points = ofType<PointMark>('point');
export const rects = ofType<RectMark>('rect');

/** Where a value sits in a plot area under a linear domain, computed without the engine. */
export const at = (
  area: { x: number; y: number; width: number; height: number },
  [x, y]: [number, number],
  [x0, x1]: [number, number],
  [y0, y1]: [number, number],
) => ({
  x: expect.closeTo(area.x + ((x - x0) / (x1 - x0)) * area.width, 4),
  y: expect.closeTo(area.y + area.height - ((y - y0) / (y1 - y0)) * area.height, 4),
});

export const centers = (marks: Mark[]) => points(marks).map(({ cx, cy }) => ({ x: cx, y: cy }));
export const vertices = (marks: Mark[]) =>
  lines(marks).flatMap((line) => line.points.map(({ x, y }) => ({ x, y })));
