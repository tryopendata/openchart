import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { renderChartSVG } from '../svg-renderer';
import { runTransition } from '../transition';

// Issue #178's two-series temporal line chart. Disable only the mount entrance
// so tests can drive update motion independently of intersection/CSS timing.
const spec: ChartSpec = {
  animation: { enter: false, update: true, exit: true },
  mark: { type: 'line' },
  data: [
    { d: '2020-01-01', v: 10, s: 'A' },
    { d: '2021-01-01', v: 30, s: 'A' },
    { d: '2022-01-01', v: 20, s: 'A' },
    { d: '2023-01-01', v: 40, s: 'A' },
    { d: '2020-01-01', v: 5, s: 'B' },
    { d: '2021-01-01', v: 15, s: 'B' },
    { d: '2022-01-01', v: 25, s: 'B' },
    { d: '2023-01-01', v: 12, s: 'B' },
  ],
  encoding: {
    x: { field: 'd', type: 'temporal' },
    y: { field: 'v', type: 'quantitative' },
    color: { field: 's', type: 'nominal' },
  },
};
const titled: ChartSpec = { ...spec, chrome: { title: 'Updated chart' } };

let frames: Map<number, FrameRequestCallback>;
let frameId: number;
beforeEach(() => {
  frames = new Map();
  frameId = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    frames.set(++frameId, cb);
    return frameId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});
function frame(time: number) {
  const callbacks = [...frames.values()];
  frames.clear();
  for (const cb of callbacks) cb(time);
}
function mount(input = spec) {
  const container = createContainer(600, 300);
  const chart = createChart(container, input);
  onTestFinished(() => chart.destroy());
  return { container, chart };
}
function labels(root: ParentNode, axis = 'y') {
  return [...root.querySelectorAll<SVGElement>(`.oc-axis-${axis} .oc-axis-tick:not(.oc-ghost)`)];
}
function positions(root: ParentNode) {
  return labels(root).map((label) => Number(label.getAttribute('y')));
}
function expectInlineOffset(root: ParentNode) {
  const ticks = labels(root);
  expect(ticks.length).toBeGreaterThan(0);
  for (const tick of ticks) {
    const key = tick.getAttribute('data-tick-key');
    const grid = root.querySelector(`.oc-axis-y .oc-gridline[data-tick-key="${key}"]`);
    expect(grid, `gridline for ${key}`).not.toBeNull();
    expect(Number(tick.getAttribute('y')), `label ${key}`).toBeCloseTo(
      Number(grid!.getAttribute('y1')) - 6,
      8,
    );
    expect(tick.getAttribute('text-anchor')).toBe('start');
  }
}
function geometry(el: Element) {
  return Object.fromEntries(
    ['x', 'y', 'text-anchor', 'dominant-baseline', 'transform'].map((attr) => [
      attr,
      el.getAttribute(attr),
    ]),
  );
}
function appearance(el: Element) {
  // The exit fade owns opacity; every static typography property must match.
  const style = (el as SVGElement).style;
  return {
    class: [...el.classList].filter((name) => name !== 'oc-ghost'),
    style: Object.fromEntries(
      Array.from(style)
        .filter((name) => name !== 'opacity')
        .map((name) => [name, style.getPropertyValue(name)]),
    ),
    fontVariant: el.getAttribute('font-variant'),
  };
}
function fresh(layout: ChartLayout) {
  return renderChartSVG(
    layout,
    createContainer(layout.dimensions.width, layout.dimensions.height),
  ) as SVGSVGElement;
}
function transition(prev: ChartLayout, next: ChartLayout) {
  const svg = fresh(next);
  const handle = runTransition({
    svg,
    prevLayout: prev,
    nextLayout: next,
    animation: next.animation!,
    manual: true,
    onComplete: () => {},
  });
  onTestFinished(() => handle.cancel());
  return { svg, handle };
}
function compile(input: ChartSpec) {
  return compileChart(input, { width: 600, height: 300 });
}

describe('axis label geometry through updates', () => {
  it('keeps the inline offset on mount, moving animated frames, settled update and animation:false', () => {
    const { container, chart } = mount();
    expectInlineOffset(container);
    const initial = positions(container);
    chart.update(titled);
    expect(container.querySelector('.oc-transitioning')).not.toBeNull();
    expectInlineOffset(container);
    frame(0);
    frame(100);
    expectInlineOffset(container);
    expect(positions(container)).not.toEqual(initial);
    frame(3000);
    expect(container.querySelector('.oc-transitioning')).toBeNull();
    expectInlineOffset(container);
    const settled = positions(container);
    chart.update({ ...titled, animation: false });
    expectInlineOffset(container);
    expect(positions(container)).toEqual(settled);
  });

  it('keeps entering ticks offset at the from-state, mid-transition, end frame and cancel', () => {
    const { container, chart } = mount();
    const oldKeys = labels(container).map((el) => el.getAttribute('data-tick-key'));
    const next: ChartSpec = {
      ...titled,
      encoding: {
        ...spec.encoding,
        y: { field: 'v', type: 'quantitative', scale: { domain: [0, 80] } },
      },
    };
    const handle = chart.beginManualUpdate(next)!;
    expect(handle).not.toBeNull();
    expect(
      labels(container).some((el) => !oldKeys.includes(el.getAttribute('data-tick-key'))),
    ).toBe(true);
    for (const t of [0, handle.totalMs / 2, handle.totalMs]) {
      handle.step(t);
      expectInlineOffset(container);
    }
    handle.cancel();
    expectInlineOffset(container);
    expect(labels(container).map(geometry)).toEqual(labels(fresh(compile(next))).map(geometry));
  });

  it('keeps the offset through an interrupting animated update', () => {
    const { container, chart } = mount({ ...spec, animation: false });
    const handle = chart.beginManualUpdate(titled)!;
    expect(handle).not.toBeNull();
    handle.step(handle.totalMs / 3);
    chart.update({
      ...titled,
      encoding: {
        ...spec.encoding,
        y: { field: 'v', type: 'quantitative', scale: { domain: [0, 80] } },
      },
    });
    expect(handle.running).toBe(false);
    expect(container.querySelector('.oc-transitioning')).not.toBeNull();
    expectInlineOffset(container);
    frame(0);
    frame(100);
    expectInlineOffset(container);
    frame(3000);
    expectInlineOffset(container);
    expect(container.querySelector('.oc-transitioning')).toBeNull();
  });

  // Regression guard for the existing render/cancel contract, independent of
  // the offset fix: each entry point must cancel the old clock and draw a
  // settled axis. Keep the assertions after the operation under test.
  it('theme, resize and entrance replay cancel motion and keep settled inline labels', () => {
    for (const entry of ['setTheme', 'resize', 'replayEntrance'] as const) {
      const { container, chart } = mount({ ...spec, animation: false });
      const next =
        entry === 'replayEntrance'
          ? { ...titled, animation: { enter: true, update: true } }
          : titled;
      const handle = chart.beginManualUpdate(next)!;
      expect(handle).not.toBeNull();
      handle.step(handle.totalMs / 3);
      if (entry === 'setTheme') chart.setTheme({ theme: { fonts: { sizes: { axisTick: 14 } } } });
      else if (entry === 'resize') chart.resize();
      else chart.replayEntrance();
      expect.soft(handle.running, entry).toBe(false);
      expectInlineOffset(container);
      expect(container.querySelector('.oc-transitioning')).toBeNull();
    }
  });

  it.each([
    'inline',
    'gutter',
  ] as const)('uses each axis endpoint when switching to %s ticks', (tickPosition) => {
    const before: ChartSpec = {
      ...spec,
      encoding: {
        ...spec.encoding,
        y: {
          field: 'v',
          type: 'quantitative',
          axis: { tickPosition: tickPosition === 'inline' ? 'gutter' : 'inline' },
        },
      },
    };
    const after: ChartSpec = {
      ...titled,
      encoding: {
        ...spec.encoding,
        y: { field: 'v', type: 'quantitative', axis: { tickPosition } },
      },
    };
    const { container, chart } = mount(before);
    const previous = new Map(
      labels(container).map((el) => [el.getAttribute('data-tick-key'), el.getAttribute('y')]),
    );
    const handle = chart.beginManualUpdate(after)!;
    expect(handle).not.toBeNull();
    const matched = labels(container).filter((label) =>
      previous.has(label.getAttribute('data-tick-key')),
    );
    expect(matched.length).toBeGreaterThan(0);
    for (const label of matched) {
      expect(label.getAttribute('y')).toBe(previous.get(label.getAttribute('data-tick-key')));
    }
    handle.step(handle.totalMs / 2);
    handle.cancel();
    expect(labels(container).map(geometry)).toEqual(labels(fresh(compile(after))).map(geometry));
  });

  it('keeps departing inline labels at their previous geometry and appearance while fading', () => {
    const prev = compile({
      ...spec,
      theme: { fonts: { sizes: { axisTick: 14 } } },
      encoding: {
        ...spec.encoding,
        y: { field: 'v', type: 'quantitative', scale: { domain: [0, 80] } },
      },
    });
    const next = compile(titled);
    const previous = labels(fresh(prev));
    const nextKeys = new Set(labels(fresh(next)).map((el) => el.getAttribute('data-tick-key')));
    const departing = previous.filter((el) => !nextKeys.has(el.getAttribute('data-tick-key')));
    expect(departing.length).toBeGreaterThan(0);
    const { svg, handle } = transition(prev, next);
    const ghosts = [...svg.querySelectorAll('.oc-axis-y .oc-axis-tick.oc-ghost')];
    for (const t of [0, 50]) {
      handle.step(t);
      expect(ghosts.map(geometry)).toEqual(departing.map(geometry));
      expect(ghosts.map(appearance)).toEqual(departing.map(appearance));
    }
    handle.step(handle.totalMs);
    expect(svg.querySelector('.oc-axis-y .oc-ghost')).toBeNull();
    expectInlineOffset(svg);
  });

  describe.each([330, 360, 680])('real band x labels at %spx', (width) => {
    it.each(
      [12, 14].flatMap((fontSize) => [0, -45, 45].map((angle) => ({ fontSize, angle }))),
    )('keeps departing labels at their clamped $angle degree pivot with $fontSize px ticks', ({
      fontSize,
      angle,
    }) => {
      const categories = [
        'A very long first category label',
        'Middle A',
        'Middle B',
        'Middle C',
        'Middle D',
        'Middle E',
        'A very long last category label',
      ];
      const makeSpec = (values: string[], padding: number): ChartSpec => ({
        mark: 'bar',
        animation: { enter: false, update: true, exit: true },
        theme: { fonts: { sizes: { axisTick: fontSize } } },
        data: values.map((category, i) => ({ category, value: 10 + i * 10 })),
        encoding: {
          x: {
            field: 'category',
            type: 'nominal',
            axis: { labelAngle: angle, labelPadding: padding, values },
          },
          y: { field: 'value', type: 'quantitative' },
        },
      });
      const prev = compileChart(makeSpec(categories, 17), { width, height: 400 });
      const next = compileChart(makeSpec([...categories.slice(1, -1), 'New category'], 9), {
        width,
        height: 400,
      });
      expect(prev.axes.x!.tickAngle).toBe(angle);
      const nudged = prev.axes.x!.ticks.filter(
        (tick) => tick.labelPosition !== undefined && tick.labelPosition !== tick.position,
      );
      expect(nudged.length).toBeGreaterThan(0);
      const nextKeys = new Set(
        labels(fresh(next), 'x').map((el) => el.getAttribute('data-tick-key')),
      );
      const departing = labels(fresh(prev), 'x').filter(
        (el) => !nextKeys.has(el.getAttribute('data-tick-key')),
      );
      expect(departing.length).toBeGreaterThan(0);
      const { svg, handle } = transition(prev, next);
      for (const t of [0, 50]) {
        handle.step(t);
        const ghosts = [...svg.querySelectorAll('.oc-axis-x .oc-axis-tick.oc-ghost')];
        expect(ghosts.map(geometry)).toEqual(departing.map(geometry));
        expect(ghosts.map(appearance)).toEqual(departing.map(appearance));
      }
      // End-of-exit removal is an existing lifecycle regression guard.
      handle.step(handle.totalMs);
      expect(svg.querySelector('.oc-axis-x .oc-axis-tick.oc-ghost')).toBeNull();
    });
  });
});
