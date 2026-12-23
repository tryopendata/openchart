/** Two layers with their own x axes, drawn, updated, inspected and edited in a live chart. */
import type { LayerSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer, createMouseEvent } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart, type MountOptions } from '../mount';
import { renderStaticSVG } from '../static';

const charts: ChartInstance[] = [];
afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  document.body.replaceChildren();
});

const q = (field: string, extra: object = {}) => ({ field, type: 'quantitative', ...extra });
const pinned = (field: string, domain: number[], title: string) =>
  q(field, { title, scale: { domain }, axis: { title } });
const rows = [
  { speed: 4, price: 200, score: 1 },
  { speed: 5, price: 400, score: 2 },
  { speed: 7, price: 300, score: 3 },
];
const spec = (mark = 'point', prices = [200, 400], extra: object = {}) =>
  ({
    animation: { enter: false, update: { duration: 700 } },
    data: rows,
    encoding: { y: q('score') },
    resolve: { scale: { x: 'independent' } },
    layer: [
      { mark, encoding: { x: pinned('speed', [4, 7], 'Speed') } },
      { mark, encoding: { x: pinned('price', prices, 'Price') } },
    ],
    ...extra,
  }) as LayerSpec;

function mount(input = spec(), options: MountOptions = {}) {
  const container = createContainer();
  const chart = createChart(container, input, { autoResize: false, ...options });
  charts.push(chart);
  const svg = container.querySelector('svg')!;
  Object.defineProperty(svg, 'viewBox', {
    configurable: true,
    value: { baseVal: { x: 0, y: 0, width: 600, height: 400 } },
  });
  svg.getBoundingClientRect = container.getBoundingClientRect;
  return { container, chart, svg };
}
const labels = (root: ParentNode, axis: string) =>
  [...root.querySelectorAll(`.oc-axis-${axis} .oc-axis-tick:not(.oc-ghost)`)].map(
    ({ textContent }) => textContent,
  );
const tooltip = (container: Element) =>
  container.querySelector('[role="tooltip"]')?.textContent ?? '';

describe('drawing the top x axis', () => {
  it('puts its title and labels above the plot, in the live and the static SVG alike', () => {
    const { chart, svg } = mount();
    const { area } = chart.layout;
    const page = document.createElement('div');
    page.innerHTML = renderStaticSVG(spec(), { width: 600, height: 400 });
    for (const root of [svg, page]) {
      expect([labels(root, 'x'), labels(root, 'x2')]).toEqual([
        ['4', '5', '6', '7'],
        ['200', '250', '300', '350', '400'],
      ]);
      const top = root.querySelector('.oc-axis-x2')!;
      expect(top.querySelector('.oc-axis-title')?.textContent).toBe('Price');
      const y = (selector: string) => Number(top.querySelector(selector)?.getAttribute('y'));
      expect(y('.oc-axis-tick')).toBeLessThan(area.y);
      expect(y('.oc-axis-title')).toBeLessThan(y('.oc-axis-tick') - 12);
      expect(top.querySelector('.oc-gridline, .oc-axis-line')).toBeNull();
    }
  });

  it('runs rotated labels away from the plot', () => {
    const angled = (labelAngle: number) => {
      const x = q('price', { axis: { labelAngle } });
      const [first] = spec().layer;
      const { svg } = mount(
        spec('point', [], { layer: [first, { mark: 'point', encoding: { x } }] }),
      );
      return svg.querySelector('.oc-axis-x2 .oc-axis-tick')?.getAttribute('text-anchor');
    };
    expect([angled(-45), angled(45)]).toEqual(['start', 'end']);
  });

  it('exports the figure with both axes', () => {
    const { chart } = mount();
    const page = document.createElement('div');
    // happy-dom stops parsing an SVG at its style element.
    page.innerHTML = chart.export('svg').replace(/<style[\s\S]*?<\/style>/g, '');
    expect([labels(page, 'x').length, labels(page, 'x2').length]).toEqual([4, 5]);
  });

  it('lists both measures in the screen reader table', () => {
    const { container } = mount();
    const cells = [...container.querySelectorAll('table th')].map(({ textContent }) => textContent);
    expect(cells).toEqual(expect.arrayContaining(['Speed', 'score', 'Price']));
    expect(container.querySelectorAll('table tbody tr')).toHaveLength(6);
  });
});

describe('updating a chart with two x axes', () => {
  it('slides the top ticks and its marks together, leaving the bottom axis alone', () => {
    const { container, chart } = mount();
    const tick = (axis: string, label: string) =>
      Number(
        [...container.querySelectorAll(`.oc-axis-${axis} .oc-axis-tick:not(.oc-ghost)`)]
          .find(({ textContent }) => textContent === label)
          ?.getAttribute('x'),
      );
    const price = () => Number(container.querySelectorAll('.oc-mark-point')[5].getAttribute('cx'));
    const before = [tick('x2', '300'), price(), tick('x', '5')];
    expect(before[1]).toBeCloseTo(before[0], 6);
    const handle = chart.beginManualUpdate(spec('point', [200, 600]))!;
    expect([tick('x2', '300'), price()]).toEqual(before.slice(0, 2));
    handle.step(handle.totalMs / 2);
    const middle = [tick('x2', '300'), price()];
    handle.step(handle.totalMs);
    const after = [tick('x2', '300'), price(), tick('x', '5')];
    expect(after[1]).toBeCloseTo(after[0], 6);
    expect(middle[0]).toBeLessThan(before[0]);
    expect(middle[0]).toBeGreaterThan(after[0]);
    expect(middle[1]).toBeCloseTo(middle[0], 1);
    expect(after[2]).toBe(before[2]);
  });
});

describe('inspecting two x scales', () => {
  it('shows each point with its own measure', () => {
    const { container } = mount();
    const points = [...container.querySelectorAll('.oc-marks .oc-mark-point')];
    const read = (index: number) => {
      points[index].dispatchEvent(createMouseEvent('mouseenter'));
      return tooltip(container);
    };
    expect(read(0)).toContain('Speed');
    expect(read(0)).not.toContain('Price');
    expect(read(3)).toContain('Price');
    expect(read(3)).not.toContain('Speed');
  });

  // At the plot's left edge the layers sit at 4 and 200, both with a score of 1. The middle of the
  // plot is 300 on the price axis, where the score is 3, near no speed.
  it('reads one layer at a time, choosing the line under the pointer', () => {
    const { container, chart, svg } = mount(spec('line'));
    const { area } = chart.layout;
    const overlay = container.querySelector('[data-voronoi-overlay]')!;
    const at = (x: number, y: number) => {
      overlay.dispatchEvent(
        createMouseEvent('mousemove', area.x + area.width * x, area.y + area.height * y),
      );
      const dots = [...svg.querySelectorAll<SVGElement>('[data-snap-dots] circle')];
      return [
        tooltip(container),
        dots.filter((dot) => dot.style.display !== 'none').length,
      ] as const;
    };
    const right = at(1, 0);
    expect(right).toEqual([expect.stringContaining('Speed'), 1]);
    expect(right[0]).not.toContain('Price');
    const middle = at(0.5, 0);
    expect(middle).toEqual([expect.stringContaining('Price'), 1]);
    expect(middle[0]).not.toContain('Speed');
  });

  it('steps along one layer by keyboard and moves to the other with ArrowDown', () => {
    const { container } = mount(spec('line'));
    const press = (key: string) => {
      container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      return tooltip(container);
    };
    container.dispatchEvent(new FocusEvent('focus'));
    const speeds = [tooltip(container), press('ArrowRight'), press('ArrowRight')];
    for (const text of speeds) {
      expect(text).toContain('Speed');
      expect(text).not.toContain('Price');
    }
    expect(new Set(speeds).size).toBe(3);
    const other = press('ArrowDown');
    expect(other).toContain('Price');
    expect(other).not.toContain('Speed');
    expect(press('ArrowLeft')).toContain('Price');
    expect(press('ArrowUp')).toContain('Speed');
  });
});

describe('editing a chart with two x scales', () => {
  it('selects the top axis under its own name', async () => {
    const onSelect = vi.fn();
    const { container, svg } = mount(spec(), { interaction: 'select', onSelect });
    svg.querySelector('.oc-axis-x2 .oc-axis-tick')!.dispatchEvent(createMouseEvent('click'));
    expect(onSelect).toHaveBeenLastCalledWith({ type: 'axis', axis: 'x2' });
    await vi.waitFor(() => expect(container.textContent).toContain('Selected Top X axis'));
  });

  it('places lines and ranges on y, and never writes an x coordinate', () => {
    const onEdit = vi.fn();
    const { container, chart } = mount(spec(), { interaction: 'edit', onEdit });
    const { area } = chart.layout;
    const place = (tool: Parameters<ChartInstance['setPlacementTool']>[0]) => {
      onEdit.mockClear();
      chart.setPlacementTool(tool);
      const surface = container.querySelector('.oc-placement-surface')!;
      const [x, y] = [area.x + area.width / 4, area.y + area.height / 4];
      surface.dispatchEvent(createMouseEvent('mousedown', x, y));
      document.dispatchEvent(createMouseEvent('mousemove', x + 80, y + 30));
      document.dispatchEvent(createMouseEvent('mouseup', x + 80, y + 30));
      const input = container.querySelector('textarea');
      input?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
      const added = onEdit.mock.calls[0]?.[0].ops[0].value;
      return added && Object.keys(added).sort();
    };
    expect(place({ type: 'refline' })).toEqual(['type', 'y']);
    expect(place({ type: 'range', axis: 'x' })).toEqual(['type', 'y1', 'y2']);
    expect(place({ type: 'text' })).toBeUndefined();
    expect(place({ type: 'refline', axis: 'x' })).toBeUndefined();
  });

  it('opens no note editor on a double-click in the plot', () => {
    const open = (input: LayerSpec) => {
      const { container, chart, svg } = mount(input, { interaction: 'edit', onEdit: vi.fn() });
      const { area } = chart.layout;
      svg.dispatchEvent(
        createMouseEvent('dblclick', area.x + area.width * 0.6, area.y + area.height * 0.8),
      );
      return container.querySelector('textarea') !== null;
    };
    const shared = { resolve: undefined, layer: [spec().layer[0]] };
    expect([open(spec()), open(spec('point', [], shared))]).toEqual([false, true]);
  });
});
