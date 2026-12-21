/** Pointer placement, previews and committed chart edits. */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { invertScale } from '../interactions/invert';
import { type ChartInstance, createChart } from '../mount';

const spec: ChartSpec = {
  mark: 'line',
  animation: false,
  data: ['Jan', 'Feb', 'Mar', 'Apr', 'May'].map((month, i) => ({
    month,
    date: `2024-0${i + 1}-01`,
    value: i * 10,
  })),
  encoding: { x: { field: 'date', type: 'temporal' }, y: { field: 'value', type: 'quantitative' } },
};
const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.replaceChildren();
});
function mount(
  initial: ChartSpec | LayerSpec = spec,
  interaction: 'read' | 'select' | 'edit' = 'edit',
) {
  const container = createContainer();
  const onEdit = vi.fn();
  const onPlacementToolChange = vi.fn();
  const chart = createChart(container, initial, {
    interaction,
    autoResize: false,
    onEdit,
    onPlacementToolChange,
  });
  charts.push(chart);
  const svg = container.querySelector('svg')!;
  Object.defineProperty(svg, 'viewBox', {
    configurable: true,
    value: { baseVal: { x: 0, y: 0, width: 600, height: 400 } },
  });
  svg.getBoundingClientRect = container.getBoundingClientRect;
  const surface = () => container.querySelector<SVGRectElement>('.oc-placement-surface')!;
  const point = (x: number, y: number) => ({
    x: chart.layout.area.x + x * chart.layout.area.width,
    y: chart.layout.area.y + y * chart.layout.area.height,
  });
  const drag = (from: { x: number; y: number }, to = from) => {
    surface().dispatchEvent(createMouseEvent('mousedown', from.x, from.y));
    document.dispatchEvent(createMouseEvent('mousemove', to.x, to.y));
    document.dispatchEvent(createMouseEvent('mouseup', to.x, to.y));
  };
  const finish = (text = '', key = 'Enter') => {
    const input = container.querySelector('textarea');
    expect(input).not.toBeNull();
    if (!input) throw new Error('Missing placement editor');
    input.value = text;
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  };
  return { container, chart, onEdit, onPlacementToolChange, surface, point, drag, finish };
}

describe('annotation placement', () => {
  it.each(['read', 'select'] as const)('ignores tools in %s mode', (mode) => {
    const m = mount(spec, mode);
    m.chart.setPlacementTool({ type: 'text' });
    expect(m.chart.getPlacementTool()).toBeNull();
    expect(m.surface()).toBeNull();
  });
  it('arms a focused plot surface, shields reader hover and restores focus without notifying on host disarm', () => {
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();
    const m = mount();
    m.chart.setPlacementTool({ type: 'text' });
    const area = m.chart.layout.area;
    expect(['x', 'y', 'width', 'height'].map((key) => m.surface().getAttribute(key))).toEqual(
      [area.x, area.y, area.width, area.height].map(String),
    );
    expect(m.surface().getAttribute('role')).toBe('application');
    expect(document.activeElement).toBe(m.surface());
    expect(m.container.classList.contains('oc-chart--placing')).toBe(true);
    m.surface().dispatchEvent(createMouseEvent('mousemove', 200, 200));
    expect(m.container.querySelector<HTMLElement>('.oc-tooltip')?.style.display).not.toBe('block');
    m.chart.setPlacementTool(null);
    expect(document.activeElement).toBe(button);
    expect(m.onPlacementToolChange).not.toHaveBeenCalled();
  });
  it('places text with ISO coordinates once, then disarms', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'text' });
    const p = m.point(0.4, 0.6);
    m.drag(p);
    m.finish('Peak');
    expect(m.onEdit.mock.calls).toEqual([
      [
        {
          ops: [
            {
              op: 'add',
              path: '/annotations/-',
              value: {
                type: 'text',
                x: invertScale(m.chart.layout.xInvert!, p.x),
                y: invertScale(m.chart.layout.yInvert!, p.y),
                text: 'Peak',
              },
            },
          ],
        },
      ],
    ]);
    expect(m.chart.getPlacementTool()).toBeNull();
    expect(m.onPlacementToolChange.mock.calls).toEqual([[null]]);
  });
  it('keeps text armed after empty input or editor Escape, then idle Escape disarms', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'text' });
    m.drag(m.point(0.5, 0.5));
    m.finish();
    expect(m.chart.getPlacementTool()).toEqual({ type: 'text' });
    m.drag(m.point(0.5, 0.5));
    m.finish('ignored', 'Escape');
    expect(m.onEdit).not.toHaveBeenCalled();
    expect(m.chart.getPlacementTool()).toEqual({ type: 'text' });
    m.surface().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(m.onPlacementToolChange.mock.calls).toEqual([[null]]);
  });
  it.each([false, true])('previews and commits ordered temporal ranges, reversed=%s', (reverse) => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    const a = m.point(0.2, 0.4);
    const b = m.point(0.8, 0.5);
    const [from, to] = reverse ? [b, a] : [a, b];
    m.surface().dispatchEvent(createMouseEvent('mousedown', from.x, from.y));
    document.dispatchEvent(createMouseEvent('mousemove', to.x, to.y));
    const preview = m.container.querySelector('.oc-placement-preview')!;
    expect(Number(preview.getAttribute('x'))).toBeCloseTo(a.x);
    expect(Number(preview.getAttribute('width'))).toBeCloseTo(b.x - a.x);
    expect(Number(preview.getAttribute('height'))).toBe(m.chart.layout.area.height);
    expect(preview.getAttribute('fill')).toBe('#09090b');
    expect(preview.getAttribute('fill-opacity')).toBe('0.065');
    document.dispatchEvent(createMouseEvent('mouseup', to.x, to.y));
    m.finish('Recession');
    expect(m.onEdit.mock.calls).toEqual([
      [
        {
          ops: [
            {
              op: 'add',
              path: '/annotations/-',
              value: {
                type: 'range',
                x1: invertScale(m.chart.layout.xInvert!, a.x),
                x2: invertScale(m.chart.layout.xInvert!, b.x),
                label: 'Recession',
              },
            },
          ],
        },
      ],
    ]);
  });
  it.each([
    undefined,
    'x',
  ] as const)('uses vertical range direction or forced %s and allows empty labels', (axis) => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range', axis });
    const a = m.point(0.3, 0.2);
    const b = m.point(0.4, 0.8);
    m.drag(a, b);
    m.finish();
    const value = axis
      ? {
          type: 'range',
          x1: invertScale(m.chart.layout.xInvert!, a.x),
          x2: invertScale(m.chart.layout.xInvert!, b.x),
        }
      : {
          type: 'range',
          y1: invertScale(m.chart.layout.yInvert!, b.y),
          y2: invertScale(m.chart.layout.yInvert!, a.y),
        };
    expect(m.onEdit.mock.calls).toEqual([
      [{ ops: [{ op: 'add', path: '/annotations/-', value }] }],
    ]);
  });
  it('snaps band range endpoints and ignores a short drag', () => {
    const m = mount({
      ...spec,
      mark: 'bar',
      encoding: { ...spec.encoding, x: { field: 'month', type: 'nominal' } },
    });
    m.chart.setPlacementTool({ type: 'range' });
    const positions = m.chart.layout.xInvert!.positions!;
    const a = { x: positions[1], y: m.point(0, 0.5).y };
    m.drag(a, { x: a.x + 2, y: a.y });
    expect(m.container.querySelector('textarea')).toBeNull();
    m.drag(a, { ...a, x: positions[3] });
    m.finish();
    expect(m.onEdit.mock.calls).toEqual([
      [
        {
          ops: [
            { op: 'add', path: '/annotations/-', value: { type: 'range', x1: 'Feb', x2: 'Apr' } },
          ],
        },
      ],
    ]);
  });
  it.each(['default', 'x', 'horizontal'] as const)('places a refline on %s axis', (kind) => {
    const initial =
      kind === 'horizontal'
        ? {
            ...spec,
            mark: 'bar' as const,
            encoding: {
              x: { field: 'value', type: 'quantitative' as const },
              y: { field: 'month', type: 'nominal' as const },
            },
          }
        : spec;
    const m = mount(initial);
    m.chart.setPlacementTool({ type: 'refline', ...(kind === 'x' ? { axis: 'x' } : {}) });
    const p = m.point(0.4, 0.6);
    m.drag(p);
    m.finish();
    const axis = kind === 'default' ? 'y' : 'x';
    expect(m.onEdit.mock.calls).toEqual([
      [
        {
          ops: [
            {
              op: 'add',
              path: '/annotations/-',
              value: {
                type: 'refline',
                [axis]: invertScale(
                  axis === 'x' ? m.chart.layout.xInvert! : m.chart.layout.yInvert!,
                  p[axis],
                ),
              },
            },
          ],
        },
      ],
    ]);
  });
  it('uses the layer annotation source path', () => {
    const m = mount({ layer: [spec] });
    m.chart.setPlacementTool({ type: 'text' });
    m.drag(m.point(0.5, 0.5));
    m.finish('Layer');
    expect(m.onEdit.mock.calls[0][0].ops[0].path).toBe('/layer/0/annotations/-');
  });
  it('cancels a drag on update but preserves the armed tool', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    const p = m.point(0.2, 0.5);
    m.surface().dispatchEvent(createMouseEvent('mousedown', p.x, p.y));
    document.dispatchEvent(createMouseEvent('mousemove', p.x + 80, p.y));
    expect(m.container.querySelector('.oc-placement-preview')).not.toBeNull();
    m.chart.update({ ...spec });
    document.dispatchEvent(createMouseEvent('mouseup', p.x + 80, p.y));
    expect(m.container.querySelector('.oc-placement-preview, textarea')).toBeNull();
    expect(m.surface()).not.toBeNull();
    expect(m.chart.getPlacementTool()).toEqual({ type: 'range' });
    expect(m.onEdit).not.toHaveBeenCalled();
  });
  it('cancels a pointer range with Escape and keeps the tool armed', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    const p = m.point(0.2, 0.4);
    m.surface().dispatchEvent(createMouseEvent('mousedown', p.x, p.y));
    document.dispatchEvent(createMouseEvent('mousemove', p.x + 80, p.y));
    m.surface().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(m.chart.getPlacementTool()).toEqual({ type: 'range' });
    expect(m.container.querySelector('.oc-placement-preview, textarea')).toBeNull();
    expect(m.onEdit).not.toHaveBeenCalled();
    expect(m.onPlacementToolChange).not.toHaveBeenCalled();
  });
  it('positions the range editor from the release span even without a final move event', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    const a = m.point(0.8, 0.5);
    const b = m.point(0.2, 0.6);
    m.surface().dispatchEvent(createMouseEvent('mousedown', a.x, a.y));
    document.dispatchEvent(createMouseEvent('mouseup', b.x, b.y));
    expect(Number.parseFloat(m.container.querySelector('textarea')!.style.left)).toBeCloseTo(
      b.x - 4,
    );
    expect(Number.parseFloat(m.container.querySelector('textarea')!.style.top)).toBeCloseTo(
      m.chart.layout.area.y - 4,
    );
  });
  it.each([
    'text',
    'refline',
  ] as const)('uses a dragged endpoint for %s and cancels its editor on update', (type) => {
    const m = mount();
    m.chart.setPlacementTool({ type });
    const a = m.point(0.2, 0.3);
    const b = m.point(0.7, 0.8);
    m.drag(a, b);
    expect(Number.parseFloat(m.container.querySelector('textarea')!.style.left)).toBeCloseTo(
      b.x - 4,
    );
    m.chart.update({ ...spec });
    expect(m.container.querySelector('textarea')).toBeNull();
    expect(m.chart.getPlacementTool()).toEqual({ type });
    expect(m.onEdit).not.toHaveBeenCalled();
  });
  it.each([
    'range',
    'refline',
  ] as const)('Escape in a %s label cancels without disarming', (type) => {
    const m = mount();
    m.chart.setPlacementTool({ type });
    m.drag(m.point(0.2, 0.5), m.point(0.6, 0.6));
    m.finish('', 'Escape');
    expect(m.chart.getPlacementTool()).toEqual({ type });
    expect(m.container.querySelector('.oc-placement-preview, textarea')).toBeNull();
    expect(m.onEdit).not.toHaveBeenCalled();
    expect(m.onPlacementToolChange).not.toHaveBeenCalled();
  });
  it('keeps tools armed on faceted panels without inversions', () => {
    const m = mount({
      ...spec,
      data: spec.data.map((row) => ({ ...row, panel: 'A' })),
      encoding: { ...spec.encoding, facet: { field: 'panel', type: 'nominal' } },
    });
    expect(m.chart.layout.xInvert).toBeUndefined();
    expect(m.chart.layout.yInvert).toBeUndefined();
    for (const type of ['text', 'range', 'refline'] as const) {
      m.chart.setPlacementTool({ type });
      m.drag(m.point(0.2, 0.3), m.point(0.7, 0.8));
      expect(m.chart.getPlacementTool()).toEqual({ type });
      expect(m.container.querySelector('textarea')).toBeNull();
    }
    expect(m.onEdit).not.toHaveBeenCalled();
  });
  it('updates a range preview when movement bubbles from the placement surface', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    const a = m.point(0.2, 0.4);
    const b = m.point(0.6, 0.5);
    m.surface().dispatchEvent(createMouseEvent('mousedown', a.x, a.y));
    m.surface().dispatchEvent(createMouseEvent('mousemove', b.x, b.y));
    const preview = m.container.querySelector('.oc-placement-preview');
    expect(preview).not.toBeNull();
    expect(Number(preview?.getAttribute('width'))).toBeCloseTo(b.x - a.x);
    m.surface().dispatchEvent(createMouseEvent('mousemove', b.x + 10, b.y));
    expect(
      Number(m.container.querySelector('.oc-placement-preview')?.getAttribute('width')),
    ).toBeCloseTo(b.x + 10 - a.x);
    m.surface().dispatchEvent(createMouseEvent('mouseup', b.x + 10, b.y));
    m.finish();
    expect(m.onEdit).toHaveBeenCalledTimes(1);
  });
  it('keeps a single pending editor when the plot is clicked again', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'text' });
    const p = m.point(0.2, 0.4);
    m.drag(p);
    const first = m.container.querySelector('textarea')!;
    first.value = 'Original';
    m.drag(m.point(0.7, 0.8));
    expect(m.container.querySelectorAll('textarea')).toHaveLength(1);
    expect(m.container.querySelector('textarea')).toBe(first);
    m.finish('Original');
    expect(m.container.querySelector('textarea')).toBeNull();
    expect(m.onEdit.mock.calls).toEqual([
      [
        {
          ops: [
            {
              op: 'add',
              path: '/annotations/-',
              value: {
                type: 'text',
                x: invertScale(m.chart.layout.xInvert!, p.x),
                y: invertScale(m.chart.layout.yInvert!, p.y),
                text: 'Original',
              },
            },
          ],
        },
      ],
    ]);
  });
  it('releases the drag cursor override when a placement is cancelled', () => {
    const m = mount();
    m.chart.setPlacementTool({ type: 'range' });
    const p = m.point(0.3, 0.4);
    m.drag(p, { ...p, x: p.x + 2 });
    expect(m.surface().style.cursor).toBe('');
    m.surface().dispatchEvent(createMouseEvent('mousedown', p.x, p.y));
    document.dispatchEvent(new Event('pointercancel', { bubbles: true }));
    expect(m.surface().style.cursor).toBe('');
    expect(m.chart.getPlacementTool()).toEqual({ type: 'range' });
  });
});
