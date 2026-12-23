/** Two measures of the same rows: speeds of 4 to 7 on one x axis and prices of 200 to 400 on the other. */
import type { ChartLayout, LayerInput, LayerSpec, PointMark } from '@opendata-ai/openchart-core';
import { expect } from 'vitest';
import { compileLayer } from '../../compile';

export const SIZE = { width: 680, height: 420 };
export const q = (field: string, extra: object = {}) => ({
  field,
  type: 'quantitative' as const,
  ...extra,
});
export const pinned = (field: string, domain: [number, number], axis: object = {}) =>
  q(field, { scale: { domain }, axis });

export const ROWS = [
  { speed: 4, price: 200, score: 1 },
  { speed: 5, price: 400, score: 2 },
  { speed: 7, price: 300, score: 3 },
];
export const SPEED = pinned('speed', [4, 7], { title: 'Speed (m/s)' });
export const PRICE = pinned('price', [200, 400], { title: 'Price ($)' });

/** Two point layers sharing `score`, with x independent unless `extra` says otherwise. */
export const twoMeasures = (extra: object = {}) =>
  ({
    data: ROWS,
    encoding: { y: q('score') },
    resolve: { scale: { x: 'independent' } },
    layer: [
      { mark: 'point', encoding: { x: SPEED } },
      { mark: 'point', encoding: { x: PRICE } },
    ],
    ...extra,
  }) as LayerInput;

export const compile = (spec: LayerInput, options: object = {}) =>
  compileLayer(spec as LayerSpec, { ...SIZE, onWarn: () => {}, ...options });

export const points = (layout: ChartLayout, layer: number) =>
  layout.marks.filter(
    (mark): mark is PointMark =>
      mark.type === 'point' && mark.key?.startsWith(`layer:${layer}:`) === true,
  );
export const centers = (layout: ChartLayout, layer: number) =>
  points(layout, layer).map(({ cx, cy }) => [cx, cy]);
/** The pixel at a fraction of the plot width. */
export const across = ({ area }: ChartLayout, fraction: number) =>
  expect.closeTo(area.x + area.width * fraction, 6);
