/** Point radii reach the live SVG, the canvas layer and its hit testing, static SVG and updates. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { type CanvasStub, stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { createScatterCanvasLayer } from '../scatter-canvas/layer';
import { renderStaticSVG } from '../static';
import { renderChartSVG } from '../svg-renderer';
import { runTransition } from '../transition';
import { compile, pumpRaf, runToCompletion, setupRafMock } from './transition.test-support';

const DATA = [
  { id: 'a', x: 1, y: 1 },
  { id: 'b', x: 2, y: 2 },
  { id: 'c', x: 3, y: 3 },
];

/** Three keyed points whose rows with x of 2 or more take the conditional size. */
function conditional(matched: number, rest: number): ChartSpec {
  return {
    mark: 'point',
    data: DATA,
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      size: { condition: { test: { field: 'x', gte: 2 }, value: matched }, value: rest },
    },
  };
}

const base = conditional(20, 4);
const sized = (size: object): ChartSpec =>
  ({ ...base, encoding: { ...base.encoding, size } }) as ChartSpec;

const CASES: [string, ChartSpec, number[]][] = [
  ['conditional radii', base, [4, 20, 20]],
  [
    'conditional areas',
    sized({ condition: { test: { field: 'x', gte: 2 }, value: 400 }, value: 25, sizeUnit: 'area' }),
    [2.82, 11.28, 11.28],
  ],
  // Areas 25, 212.5 and 400: halfway along the field is halfway in area.
  [
    'a field between two areas',
    sized({ field: 'x', type: 'quantitative', scale: { range: [25, 400] }, sizeUnit: 'area' }),
    [2.82, 8.22, 11.28],
  ],
];

const drawnRadii = (root: ParentNode) =>
  [...root.querySelectorAll('circle.oc-mark-point')].map((el) => Number(el.getAttribute('r')));

let stub: CanvasStub;
beforeEach(() => {
  stub = stubCanvas2D();
});
afterEach(() => {
  stub.restore();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe.each(CASES)('%s', (_name, spec, expected) => {
  const close = expected.map((r) => expect.closeTo(r, 2));

  it('draw in the live SVG', () => {
    const container = createContainer();
    const chart = createChart(container, { ...spec, animation: false });
    expect(drawnRadii(container)).toEqual(close);
    chart.destroy();
  });

  it('draw in static SVG', () => {
    const svg = renderStaticSVG(spec, { width: 600, height: 400 });
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(drawnRadii(root)).toEqual(close);
  });

  it('draw on the canvas and set how far a point can be hit from', () => {
    const container = createContainer();
    const layer = createScatterCanvasLayer(container, compile(spec));
    const { marks } = layer.state;
    expect([...marks.r].slice(0, marks.n)).toEqual(close);
    const hitAt = (index: number, distance: number) =>
      layer.hitTest(marks.x[index], marks.y[index] + distance, 0)?.index;
    for (const [index, r] of expected.entries()) {
      expect(hitAt(index, r - 0.2)).toBe(index);
      expect(hitAt(index, r + 0.2)).toBeUndefined();
    }
    layer.destroy();
  });
});

it('keeps a zero size at r=0 in live SVG, static SVG and the canvas', () => {
  const spec = conditional(0, 4);
  const container = createContainer();
  const chart = createChart(container, { ...spec, animation: false });
  expect(drawnRadii(container)).toEqual([4, 0, 0]);
  chart.destroy();
  const svg = renderStaticSVG(spec, { width: 600, height: 400 });
  expect(drawnRadii(new DOMParser().parseFromString(svg, 'image/svg+xml'))).toEqual([4, 0, 0]);
  const layer = createScatterCanvasLayer(createContainer(), compile(spec));
  const { marks } = layer.state;
  expect([...marks.r].slice(0, marks.n)).toEqual([4, 0, 0]);
  layer.destroy();
});

it('tweens a conditional radius from its last size to its next one', () => {
  setupRafMock();
  const prev = compile({ ...conditional(20, 4), animation: true });
  const next = compile({ ...conditional(10, 4), animation: true });
  const svg = renderChartSVG(next, createContainer()) as SVGSVGElement;
  runTransition({
    svg,
    prevLayout: prev,
    nextLayout: next,
    animation: next.animation!,
    onComplete: () => {},
  });
  expect(drawnRadii(svg)).toEqual([4, 20, 20]);
  pumpRaf(0);
  pumpRaf(120);
  const [still, moving] = drawnRadii(svg);
  expect(still).toBe(4);
  expect(moving).toBeGreaterThan(10);
  expect(moving).toBeLessThan(20);
  runToCompletion();
  expect(drawnRadii(svg)).toEqual([4, 10, 10]);
});
