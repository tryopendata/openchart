/** A controlled chart should draw each range label where the edit preview left it. */
import {
  applyEditTransaction,
  type ChartSpec,
  type EditTransaction,
  type RangeAnnotation,
} from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart } from '../mount';

const spec = fixtures.find((row) => row.id === 'change-over-time/line-series')!.spec as ChartSpec;
const range = spec.annotations![1] as RangeAnnotation;
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});

function mount(change: Partial<RangeAnnotation> = {}) {
  const root = createContainer(330, 460);
  let current: ChartSpec = {
    ...spec,
    annotations: [spec.annotations![0], { ...range, ...change }],
  };
  const edits: EditTransaction[] = [];
  const chart = createChart(root, current, {
    interaction: 'edit',
    autoResize: false,
    onEdit(edit) {
      edits.push(edit);
      const applied = applyEditTransaction(current, edit);
      if (!applied.ok) throw new Error(applied.error.reason);
      current = applied.spec;
      chart.update(current);
    },
  });
  charts.push(chart);
  const label = () =>
    root.querySelector<SVGTextElement>('.oc-annotation-range .oc-annotation-label')!;
  // The first pin changes text-anchor from start to middle. Compare the ink's
  // left edge, not the SVG anchor that moved to the center of the same words.
  const position = () => {
    const { x, y } = chart.layout.annotations[1].bounds!;
    return { x, y };
  };
  const start = () => {
    label().dispatchEvent(createMouseEvent('mousedown', 100, 100));
    document.dispatchEvent(createMouseEvent('mousemove', 110, 120));
  };
  const end = () => document.dispatchEvent(createMouseEvent('mouseup', 110, 120));
  const key = (key: string, shiftKey = false) => {
    const svg = root.querySelector('svg')!;
    svg.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keyup', { key, shiftKey, bubbles: true }));
  };
  const band = chart.layout.annotations[1].rect!;
  return { chart, label, position, start, end, key, edits, band };
}

function automaticRange() {
  const pinned = mount({ labelOffset: { dx: 0, dy: 0 } });
  const base = pinned.position();
  pinned.chart.destroy();
  const m = mount();
  const start = m.position();
  const expected = (dx: number, dy: number) =>
    transaction(expect.closeTo(start.x + dx - base.x, 8), expect.closeTo(start.y + dy - base.y, 8));
  const dropped = (dx: number, dy: number) => ({
    x: expect.closeTo(start.x + dx, 8),
    y: expect.closeTo(start.y + dy, 8),
  });
  return { ...m, expected, dropped };
}

function transaction(dx: number, dy: number) {
  return {
    ops: [
      {
        op: 'set',
        path: '/annotations/1/labelOffset',
        value: { dx, dy },
        expect: { type: 'range', text: 'Pandemic' },
      },
    ],
  };
}

describe('range label edits', () => {
  it('keeps the preview displacement on release, recompile and a second drag', () => {
    const m = automaticRange();
    m.start();
    expect(m.label().style.transform).toBe('translate(10px, 20px)');
    m.end();
    expect(m.edits).toEqual([m.expected(10, 20)]);
    expect(m.position()).toEqual(m.dropped(10, 20));
    m.chart.resize();
    m.start();
    m.end();
    expect(m.edits).toEqual([m.expected(10, 20), m.expected(20, 40)]);
    expect(m.position()).toEqual(m.dropped(20, 40));
    expect(m.chart.layout.annotations[1].rect).toMatchObject({ x: m.band.x, width: m.band.width });
  });

  it('batches arrow keys from the fitted position, then drags from the committed offset', () => {
    vi.useFakeTimers();
    const m = automaticRange();
    m.chart.select({ type: 'annotation', index: 1 });
    m.key('ArrowLeft');
    m.key('ArrowDown', true);
    expect(m.label().style.transform).toBe('translate(-1px, 10px)');
    expect(m.edits).toEqual([]);
    vi.advanceTimersByTime(500);
    expect(m.edits).toEqual([m.expected(-1, 10)]);
    expect(m.position()).toEqual(m.dropped(-1, 10));
    m.start();
    m.end();
    expect(m.position()).toEqual(m.dropped(9, 30));
  });

  it('leaves a neighboring reference label relative to its own authored offset', () => {
    const root = createContainer(330, 460);
    const edits: EditTransaction[] = [];
    const chart = createChart(
      root,
      {
        ...spec,
        annotations: [
          range,
          { type: 'refline', y: 0, label: 'Zero', labelOffset: { dx: 2, dy: -4 } },
        ],
      },
      { interaction: 'edit', autoResize: false, onEdit: (edit) => edits.push(edit) },
    );
    charts.push(chart);
    const label = root.querySelector<SVGTextElement>(
      '.oc-annotation-refline .oc-annotation-label',
    )!;
    label.dispatchEvent(createMouseEvent('mousedown', 100, 100));
    document.dispatchEvent(createMouseEvent('mousemove', 110, 120));
    document.dispatchEvent(createMouseEvent('mouseup', 110, 120));
    expect(label.style.transform).toBe('');
    expect(edits).toEqual([
      {
        ops: [
          {
            op: 'set',
            path: '/annotations/1/labelOffset',
            value: { dx: 12, dy: 16 },
            expect: { type: 'refline', text: 'Zero' },
          },
        ],
      },
    ]);
  });

  it('flushes a held keyboard edit once on teardown and clears its timer', () => {
    vi.useFakeTimers();
    const m = automaticRange();
    m.chart.select({ type: 'annotation', index: 1 });
    m.key('ArrowRight');
    const label = m.label();
    m.chart.destroy();
    expect(label.style.transform).toBe('');
    expect(m.edits).toEqual([m.expected(1, 0)]);
    vi.advanceTimersByTime(500);
    expect(m.edits).toEqual([m.expected(1, 0)]);
  });

  it.each([
    'Escape',
    'pointercancel',
    'destroy',
  ])('restores the preview on %s without a late edit', (reason) => {
    const m = mount();
    const before = m.position();
    const label = m.label();
    m.start();
    if (reason === 'destroy') m.chart.destroy();
    else if (reason === 'Escape')
      document.dispatchEvent(new KeyboardEvent('keydown', { key: reason }));
    else document.dispatchEvent(new Event(reason));
    m.end();
    expect(label.style.transform).toBe('');
    expect(m.edits).toEqual([]);
    if (reason !== 'destroy') expect(m.position()).toEqual(before);
  });

  it.each([
    { labelOffset: { dx: 0, dy: 0 } },
    { labelAnchor: 'right', labelOffset: { dx: 5, dy: 3 } },
    { labelAnchor: 'left' },
  ] satisfies Partial<RangeAnnotation>[])('keeps %j relative to its authored anchor', (change) => {
    const m = mount(change);
    const { x, y } = m.position();
    m.start();
    m.end();
    expect(m.edits).toEqual([
      transaction((change.labelOffset?.dx ?? 0) + 10, (change.labelOffset?.dy ?? 0) + 20),
    ]);
    expect(m.position()).toEqual({ x: x + 10, y: y + 20 });
  });
});

it.each([
  { type: 'refline', x: 4, label: 'Launch' },
  { type: 'range', x1: 4, x2: 4.1, label: 'Pilot' },
] as const)('releases the last lane after a keyboard move of $label without shifting the label', (annotation) => {
  vi.useFakeTimers();
  const root = createContainer(680, 420);
  const initial: ChartSpec = {
    mark: 'point',
    animation: false,
    data: [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ],
    encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
    annotations: [annotation],
  };
  let current = initial;
  const chart = createChart(root, current, {
    interaction: 'edit',
    autoResize: false,
    onEdit(edit) {
      const applied = applyEditTransaction(current, edit);
      if (!applied.ok) throw new Error(applied.error.reason);
      current = applied.spec;
      chart.update(current);
    },
  });
  charts.push(chart);
  const before = chart.layout.annotations[0].bounds!;
  const plot = chart.layout.area;
  expect(before.y + before.height).toBeLessThanOrEqual(plot.y);
  chart.select({ type: 'annotation', index: 0 });
  const svg = root.querySelector('svg')!;
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown']) {
    svg.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: true, bubbles: true }));
    svg.dispatchEvent(new KeyboardEvent('keyup', { key, shiftKey: true, bubbles: true }));
  }
  expect(root.querySelector<SVGTextElement>('.oc-annotation-label')!.style.transform).toBe(
    'translate(10px, 30px)',
  );
  vi.advanceTimersByTime(500);
  expect(chart.layout.area.y).toBeLessThan(plot.y);
  const after = chart.layout.annotations[0].bounds!;
  expect(after.x).toBeCloseTo(before.x + 10);
  expect(after.y).toBeCloseTo(before.y + 30);
  expect(current.annotations).toEqual([
    { ...annotation, labelOffset: { dx: expect.any(Number), dy: expect.any(Number) } },
  ]);
  chart.update(initial);
  expect(chart.layout.annotations[0].bounds).toEqual(before);
  expect(chart.layout.area).toEqual(plot);
});
