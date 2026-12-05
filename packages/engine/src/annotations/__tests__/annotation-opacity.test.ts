import type { ChartSpec } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';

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

it('leaves omitted text and refline opacity undefined while retaining the range default', () => {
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
    { type: 'range', opacity: 0.1 },
  ]);
});
