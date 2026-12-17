import type { ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { invertScale } from '../interactions/invert';
import { createPlacementSession } from '../interactions/placement';
import { type ChartInstance, createChart } from '../mount';

const spec: ChartSpec = {
  mark: 'point',
  animation: false,
  data: [0, 1, 2, 3, 4].map((x) => ({ x, y: x * 10 })),
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
};
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.replaceChildren();
});
function mount(initial = spec) {
  const root = createContainer();
  const onEdit = vi.fn();
  const chart = createChart(root, initial, { interaction: 'edit', autoResize: false, onEdit });
  charts.push(chart);
  const key = (key: string, shiftKey = false) =>
    root
      .querySelector('.oc-placement-surface')!
      .dispatchEvent(
        new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
      );
  const cursor = () => root.querySelector('.oc-placement-cursor')!;
  const position = () =>
    cursor()
      .getAttribute('transform')!
      .match(/[\d.]+/g)!
      .map(Number);
  const finish = () => {
    const input = root.querySelector('textarea')!;
    expect(input).not.toBeNull();
    input.value = 'Keyboard';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  };
  return { root, chart, key, cursor, position, finish, onEdit };
}
describe('placement keyboard', () => {
  it.each([
    [
      'text',
      'Placing a text note. Click the chart, or use the arrow keys and press Enter. Escape cancels.',
    ],
    [
      'range',
      'Placing a range. Drag across the chart, or use the arrow keys and press Enter at each end. Escape cancels.',
    ],
    [
      'refline',
      'Placing a line. Click the chart, or use the arrow keys and press Enter. Escape cancels.',
    ],
  ] as const)('announces %s arming', (type, message) => {
    const m = mount();
    m.chart.setPlacementTool({ type });
    expect(m.root.querySelector('[aria-live="polite"]')?.textContent).toBe(message);
    expect(m.root.querySelector('.oc-placement-surface')?.getAttribute('aria-label')).toBe(message);
  });
  it('starts at the center, steps 2%, accelerates with Shift, clamps and announces values', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'text' });
    expect(m.cursor()).toBeNull();
    m.key('ArrowRight');
    const area = m.chart.layout.area;
    expect(m.position()).toEqual([area.x + area.width / 2, area.y + area.height / 2]);
    m.key('ArrowRight');
    expect(m.position()[0]).toBeCloseTo(area.x + area.width * 0.52);
    m.key('ArrowRight', true);
    expect(m.position()[0]).toBeCloseTo(area.x + area.width * 0.62);
    expect(m.root.querySelector('[aria-live="polite"]')?.textContent).toBe('x 2.48, y 20.0');
    for (let i = 0; i < 12; i++) m.key('ArrowRight', true);
    expect(m.position()[0]).toBe(area.x + area.width);
  });
  it('steps band categories from the middle category', () => {
    const m = mount({
      ...spec,
      mark: 'bar',
      encoding: { ...spec.encoding, x: { field: 'x', type: 'nominal' } },
    });
    m.chart.setPlacementTool({ type: 'text' });
    m.key('ArrowLeft');
    const positions = m.chart.layout.xInvert!.positions!;
    expect(m.position()[0]).toBe(positions[2]);
    m.key('ArrowRight');
    expect(m.position()[0]).toBe(positions[3]);
    m.key('ArrowRight', true);
    expect(m.position()[0]).toBe(positions[4]);
  });
  it.each([
    'text',
    'refline',
  ] as const)('opens %s at the cursor and emits inverted values', (type) => {
    const m = mount();
    m.chart.setPlacementTool({ type });
    m.key('ArrowRight');
    m.key('ArrowRight');
    const [x, y] = m.position();
    m.key('Enter');
    m.finish();
    const value =
      type === 'text'
        ? {
            type,
            x: invertScale(m.chart.layout.xInvert!, x),
            y: invertScale(m.chart.layout.yInvert!, y),
            text: 'Keyboard',
          }
        : { type, y: invertScale(m.chart.layout.yInvert!, y), label: 'Keyboard' };
    expect(m.onEdit.mock.calls).toEqual([
      [{ ops: [{ op: 'add', path: '/annotations/-', value }] }],
    ]);
  });
  it.each(['x', 'y'] as const)('takes two Enter presses for a %s range', (axis) => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range', axis });
    m.key('Enter');
    expect(m.root.querySelector('textarea')).toBeNull();
    m.key(axis === 'x' ? 'ArrowRight' : 'ArrowUp');
    expect(m.root.querySelector('.oc-placement-preview')).not.toBeNull();
    m.key('Enter');
    m.finish();
    const area = m.chart.layout.area;
    const invert = axis === 'x' ? m.chart.layout.xInvert! : m.chart.layout.yInvert!;
    const center = axis === 'x' ? area.x + area.width / 2 : area.y + area.height / 2;
    const end = center + (axis === 'x' ? area.width * 0.02 : -area.height * 0.02);
    const value = {
      type: 'range',
      [`${axis}1`]: invertScale(invert, center),
      [`${axis}2`]: invertScale(invert, end),
      label: 'Keyboard',
    };
    expect(m.onEdit.mock.calls).toEqual([
      [{ ops: [{ op: 'add', path: '/annotations/-', value }] }],
    ]);
  });
  it('consumes arrows before annotation nudges or reader navigation', () => {
    const m = mount({ ...spec, annotations: [{ type: 'text', x: 2, y: 20, text: 'Selected' }] });
    m.chart.select({ type: 'annotation', index: 0 });
    const svg = m.root.querySelector('svg')!;
    const reader = vi.fn();
    svg.addEventListener('keydown', reader);
    m.chart.setPlacementTool({ type: 'text' });
    m.key('ArrowRight');
    m.key('ArrowRight');
    expect(reader).not.toHaveBeenCalled();
    expect(m.onEdit).not.toHaveBeenCalled();
    expect(m.chart.getSelectedElement()).toMatchObject({ type: 'annotation', index: 0 });
  });
  it('extends a keyboard range only along its chosen axis', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    m.key('ArrowRight');
    const center = m.position();
    m.key('Enter');
    m.key('ArrowDown');
    expect(m.position()).toEqual(center);
    m.key('ArrowRight');
    m.key('Enter');
    m.finish();
    // A 2% pixel step on the 0..4 scale can round either side of 2.08.
    const { x, width } = m.chart.layout.area;
    const end = x + width / 2 + width * 0.02;
    const value = { type: 'range', x1: 2, x2: ((end - x) / width) * 4, label: 'Keyboard' };
    expect(m.onEdit.mock.calls).toEqual([
      [{ ops: [{ op: 'add', path: '/annotations/-', value }] }],
    ]);
  });
  it('announces dates as calendar days', () => {
    const m = mount({
      ...spec,
      mark: 'line',
      data: [
        { x: '2024-01-01', y: 0 },
        { x: '2024-01-03', y: 40 },
      ],
      encoding: { ...spec.encoding, x: { field: 'x', type: 'temporal', scale: { nice: false } } },
    });
    m.chart.setPlacementTool({ type: 'text' });
    m.key('ArrowRight');
    const date = String(invertScale(m.chart.layout.xInvert!, m.position()[0])).slice(0, 10);
    expect(date).toMatch(/^2024-01-\d\d$/);
    expect(m.root.querySelector('[aria-live="polite"]')?.textContent).toBe(`x ${date}, y 20.0`);
  });
  it('falls back to y for a keyboard range when the requested x inversion is unavailable', () => {
    const root = createContainer();
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    root.append(svg);
    const layout = { ...compileChart(spec, { width: 600, height: 400 }), xInvert: undefined };
    const emit = vi.fn();
    const session = createPlacementSession({ root, emit, onToolChange: () => {} });
    session.attach(svg, layout);
    session.setTool({ type: 'range', axis: 'x' });
    const key = (key: string) =>
      root
        .querySelector('.oc-placement-surface')!
        .dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    try {
      key('Enter');
      key('ArrowUp');
      key('Enter');
      const input = root.querySelector('textarea')!;
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(emit.mock.calls).toEqual([
        [{ type: 'add', annotation: { type: 'range', y1: 20, y2: 20.8 } }],
      ]);
    } finally {
      session.destroy();
    }
  });
  it('keeps one editor if keyboard focus returns to the armed surface', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'text' });
    m.key('Enter');
    const input = m.root.querySelector('textarea');
    m.root.querySelector<SVGRectElement>('.oc-placement-surface')!.focus();
    m.key('Enter');
    expect(m.root.querySelectorAll('textarea')).toHaveLength(1);
    expect(m.root.querySelector('textarea')).toBe(input);
    m.finish();
    expect(m.onEdit).toHaveBeenCalledTimes(1);
    expect(m.root.querySelector('textarea')).toBeNull();
  });
});
