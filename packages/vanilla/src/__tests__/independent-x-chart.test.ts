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
    expect([labels(page, 'x'), labels(page, 'x2')]).toEqual([
      ['4', '5', '6', '7'],
      ['200', '250', '300', '350', '400'],
    ]);
  });

  it('lists both measures in the screen reader table', () => {
    const { container } = mount();
    const table = [...container.querySelectorAll('table tr')].map((row) =>
      [...row.children].map(({ textContent }) => textContent),
    );
    expect(table).toEqual([
      ['Speed', 'score', 'Price'],
      ['4', '1', ''],
      ['5', '2', ''],
      ['7', '3', ''],
      ['', '1', '200'],
      ['', '2', '400'],
      ['', '3', '300'],
    ]);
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

describe('turning independent x on and off by an update', () => {
  // The layers match in all but the policy, so nothing else can rule the transition out.
  const layer = ['speed', 'price'].map((field) => ({ mark: 'point', encoding: { x: q(field) } }));
  const independent = spec('point', [], { layer });
  const shared = spec('point', [], { layer, resolve: undefined });
  /** The drawing without the ids each mount makes up. */
  const drawing = (container: Element) => {
    const svg = container.querySelector('svg')!.cloneNode(true) as Element;
    const ids = [...svg.querySelectorAll('[id]')].map(({ id }) => id);
    return ids
      .sort((a, b) => b.length - a.length)
      .reduce((html, id, index) => html.replaceAll(id, `id-${ids.length - index}`), svg.outerHTML);
  };

  it.each([
    ['on', shared, independent, 1],
    ['off', independent, shared, 0],
  ])('draws a fresh chart when it goes %s', (_name, from, to, topAxes) => {
    const fresh = drawing(mount(to).container);
    const data = rows.map((row) => ({ ...row, score: row.score ** 2 }));
    for (const interrupted of [false, true]) {
      const { container, chart } = mount(from);
      if (interrupted) {
        const handle = chart.beginManualUpdate({ ...from, data } as LayerSpec)!;
        handle.step(handle.totalMs / 2);
      }
      expect(chart.beginManualUpdate(to)).toBeNull();
      expect(container.querySelectorAll('.oc-axis-x2')).toHaveLength(topAxes);
      expect(container.querySelectorAll('.oc-ghost')).toHaveLength(0);
      expect(drawing(container)).toBe(fresh);
    }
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
        dots
          .filter((dot) => dot.style.display !== 'none')
          .map((dot) => ['cx', 'cy'].map((name) => Number(dot.getAttribute(name)))),
      ];
    };
    // Both points have the highest score, so their dots sit on the top edge of the plot.
    const dot = (x: number) => [[expect.closeTo(area.x + area.width * x, 0), top]];
    const top = expect.closeTo(area.y, 0);
    expect(at(1, 0)).toEqual(['Speed7score3', dot(1)]);
    expect(at(0.5, 0)).toEqual(['Price300score3', dot(0.5)]);
  });

  it('steps along one layer by keyboard and moves to the other with ArrowDown', () => {
    const { container } = mount(spec('line'));
    const press = (key: string) => {
      container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      return tooltip(container);
    };
    container.dispatchEvent(new FocusEvent('focus'));
    const speeds = [tooltip(container), press('ArrowRight'), press('ArrowRight')];
    expect(speeds).toEqual(['Speed4score1', 'Speed5score2', 'Speed7score3']);
    expect([press('ArrowDown'), press('ArrowLeft'), press('ArrowUp')]).toEqual([
      'Price400score2',
      'Price300score3',
      'Speed5score2',
    ]);
  });
});

describe('inspecting lines on two x scales', () => {
  const overlayMove = (
    container: Element,
    { area }: ChartInstance['layout'],
    x: number,
    y: number,
  ) => {
    container
      .querySelector('[data-voronoi-overlay]')!
      .dispatchEvent(
        createMouseEvent('mousemove', area.x + area.width * x, area.y + area.height * y),
      );
    const tip = container.querySelector('[role="tooltip"]');
    return (
      tip &&
      [...tip.querySelectorAll('.oc-tooltip-header, .oc-tooltip-row')].map((el) => el.textContent)
    );
  };

  it('names the axis under a title taken from a name column', () => {
    const data = [
      { model: 'A', speed: 4, price: 160, score: 10 },
      { model: 'B', speed: 7, price: 400, score: 30 },
    ];
    const { container, chart } = mount(spec('line', [160, 400], { data }));
    const speed = overlayMove(container, chart.layout, 0, 1);
    expect(speed).toEqual(['A', 'Speed4', 'score10']);
    container.dispatchEvent(new FocusEvent('focus'));
    const read = (key: string) => {
      container.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      return tooltip(container);
    };
    expect(read('ArrowDown')).toMatch(/A.*Price160.*score10/);
    expect(read('ArrowRight')).toMatch(/B.*Price400.*score30/);
  });

  it('does not repeat a date the title already shows', () => {
    const data = [2020, 2021].map((year, i) => ({
      day: `${year}-01-01`,
      late: `${year + 9}-01-01`,
      score: i,
    }));
    const day = (field: string) => ({ mark: 'line', encoding: { x: { field, type: 'temporal' } } });
    const { container, chart } = mount(
      spec('line', [], { data, layer: [day('day'), day('late')] }),
    );
    expect(overlayMove(container, chart.layout, 0, 1)).toEqual(['2020', 'score0']);
  });

  it('shows an x field the author listed, even when the title is the same date', () => {
    const data = [0, 1].map((i) => ({
      day: `${2020 + i}-01-01`,
      late: `${2029 + i}-01-01`,
      score: i,
    }));
    const day = (field: string) => ({ field, type: 'temporal', title: `On ${field}` });
    const layer = ['day', 'late'].map((field) => ({
      mark: 'line',
      encoding: { x: day(field), tooltip: [day(field), q('score')] },
    }));
    const { container, chart } = mount(spec('line', [], { data, layer }));
    const [title, ...rest] = overlayMove(container, chart.layout, 0, 1)!;
    expect(rest).toEqual([`On day${title}`, 'score0']);
  });

  it('ignores a layer whose points are all far from the pointer', () => {
    const long = Array.from({ length: 11 }, (_, i) => ({ a: i * 10, score: i % 2 }));
    const { container, chart } = mount(
      spec('line', [], {
        layer: [
          { mark: 'line', data: long, encoding: { x: pinned('a', [0, 100], 'Long') } },
          {
            mark: 'line',
            data: [
              { b: 0, score: 0.2 },
              { b: 5, score: 0.3 },
            ],
            encoding: { x: pinned('b', [0, 100], 'Short') },
          },
        ],
      }),
    );
    expect(overlayMove(container, chart.layout, 1, 0.7)).toEqual(['Long100', 'score0']);
    expect(overlayMove(container, chart.layout, 0.05, 0.7)).toEqual(['Short5', 'score0.30']);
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
    expect(place({ type: 'range' })).toEqual(['type', 'y1', 'y2']);
    expect(place({ type: 'range', axis: 'y' })).toEqual(['type', 'y1', 'y2']);
    expect(place({ type: 'range', axis: 'x' })).toBeUndefined();
    expect(place({ type: 'text' })).toBeUndefined();
    expect(place({ type: 'refline', axis: 'x' })).toBeUndefined();
  });

  it('keeps an x range tool armed, by pointer and keyboard, once an update splits the x axes', () => {
    const onEdit = vi.fn();
    const onPlacementToolChange = vi.fn();
    const shared = spec('point', [], { resolve: undefined, layer: [spec().layer[0]] });
    const { container, chart } = mount(shared, {
      interaction: 'edit',
      onEdit,
      onPlacementToolChange,
    });
    const tool = { type: 'range', axis: 'x' } as const;
    chart.setPlacementTool(tool);
    chart.update(spec());
    const { area } = chart.layout;
    const surface = () => container.querySelector('.oc-placement-surface')!;
    const [x, y] = [area.x + area.width / 4, area.y + area.height / 4];
    surface().dispatchEvent(createMouseEvent('mousedown', x, y));
    document.dispatchEvent(createMouseEvent('mousemove', x + 80, y + 30));
    expect(container.querySelector('.oc-placement-preview')).toBeNull();
    document.dispatchEvent(createMouseEvent('mouseup', x + 80, y + 30));
    for (const key of ['Enter', 'ArrowRight', 'ArrowDown', 'Enter'])
      surface().dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
      );
    expect(container.querySelector('.oc-placement-preview, textarea')).toBeNull();
    expect([onEdit.mock.calls, onPlacementToolChange.mock.calls]).toEqual([[], []]);
    expect(chart.getPlacementTool()).toEqual(tool);
  });

  it('leaves a dragged line label where it was dropped', () => {
    const onEdit = vi.fn();
    const input = spec('point', [200, 400], {
      encoding: { y: q('score', { scale: { domain: [0, 3] } }) },
      annotations: [{ type: 'refline', y: 3, label: 'Goal' }],
    });
    const { container, chart } = mount(input, { interaction: 'edit', onEdit });
    const before = chart.layout.annotations[0].bounds!;
    const label = container.querySelector('.oc-annotation-refline .oc-annotation-label')!;
    label.dispatchEvent(createMouseEvent('mousedown', 300, 100));
    document.dispatchEvent(createMouseEvent('mousemove', 240, 130));
    document.dispatchEvent(createMouseEvent('mouseup', 240, 130));
    const labelOffset = onEdit.mock.calls[0][0].ops[0].value;
    const [goal] = input.annotations!;
    chart.update({ ...input, annotations: [{ ...goal, labelOffset }] } as LayerSpec);
    const after = chart.layout.annotations[0].bounds!;
    expect([after.x - before.x, after.y - before.y]).toEqual([
      expect.closeTo(-60, 6),
      expect.closeTo(30, 6),
    ]);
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
    // A date axis with no rows left has no scale to read, and the figure still has two of them.
    const day = { field: 'day', type: 'temporal' };
    const empty = spec('point', [], {
      layer: [
        spec().layer[0],
        {
          mark: 'point',
          data: [{ day: '2020-01-01', score: 1 }],
          transform: [{ filter: { field: 'score', gt: 9 } }],
          encoding: { x: day },
        },
      ],
    });
    expect(mount(empty).chart.layout.x2Invert).toBeUndefined();
    expect([open(spec()), open(empty), open(spec('point', [], shared))]).toEqual([
      false,
      false,
      true,
    ]);
  });
});
