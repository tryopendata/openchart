/** Reference lines are inside the plot, or not drawn and reported (#267). */
import type {
  Annotation,
  ChartLayout,
  ChartSpec,
  LayerSpec,
  ScaleConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it, vi } from 'vitest';
import { compileChart, compileLayer, diagnoseChart } from '../../index';
import { referenceExtentRows } from '../reference-extent';
import { buildPositionalScale } from '../scales';

const size = { width: 680, height: 400 };
const at = (y: number, label = 'Target'): Annotation => ({ type: 'refline', y, label });
const across = (x: string | number, label = 'Target'): Annotation => ({
  type: 'refline',
  x,
  label,
});

function trend(annotations: Annotation[], scale?: ScaleConfig, values = [20, 28, 35]): ChartSpec {
  return {
    mark: 'line',
    data: values.map((value, i) => ({ date: `${2022 + i}-01-01`, value })),
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative', ...(scale ? { scale } : {}) },
    },
    annotations,
  };
}

const tickValues = (layout: ChartLayout, axis: 'x' | 'y') =>
  layout.axes[axis]?.ticks.map((tick) => String(tick.value));

/** Every drawn rule sits inside the plot, on its own axis. */
function expectInside(layout: ChartLayout, count = 1) {
  expect(layout.annotations).toHaveLength(count);
  const { area } = layout;
  for (const { line } of layout.annotations) {
    expect(line).toBeDefined();
    const { start, end } = line!;
    // A vertical rule may run up to its label above the plot, so check only the axis it marks.
    const vertical = start.x === end.x;
    const [position, low, high] = vertical
      ? [start.x, area.x, area.x + area.width]
      : [start.y, area.y, area.y + area.height];
    expect(position).toBeGreaterThanOrEqual(low - 0.5);
    expect(position).toBeLessThanOrEqual(high + 0.5);
  }
  expect(layout.unplacedAnnotations).toEqual([]);
}

describe('automatic domains', () => {
  it.each([400, 36, 18.5, -5])('reach a y line at %s', (value) => {
    expectInside(compileChart(trend([at(value)]), size));
  });

  it('reach a line past each end', () => {
    expectInside(compileChart(trend([at(-5), at(90)]), size), 2);
  });

  it('reach x lines on quantitative and temporal axes', () => {
    const scatter: ChartSpec = {
      mark: 'point',
      data: [
        { a: 20, b: 1 },
        { a: 35, b: 2 },
      ],
      encoding: {
        x: { field: 'a', type: 'quantitative' },
        y: { field: 'b', type: 'quantitative' },
      },
      annotations: [across(60)],
    };
    expectInside(compileChart(scatter, size));
    expectInside(compileChart(trend([across('2026-06-01')]), size));
  });

  it('stay as they were when the line is already inside', () => {
    const plain = compileChart(trend([]), size);
    const lined = compileChart(trend([at(30), across('2023-03-01')]), size);
    expect(tickValues(lined, 'y')).toEqual(tickValues(plain, 'y'));
    expect(tickValues(lined, 'x')).toEqual(tickValues(plain, 'x'));
    expectInside(lined, 2);
  });

  it('keep a date-only axis in UTC when the line has a time', () => {
    const layout = compileChart(trend([across('2025-06-01T12:00:00Z')]), size);
    expectInside(layout);
    expect(tickValues(layout, 'x')?.[0]).toBe(String(new Date('2022-01-01T00:00:00Z')));
  });

  it('reach a line on a reversed axis and on stacked bars', () => {
    expectInside(compileChart(trend([at(90)], { reverse: true }), size));
    const stacked: ChartSpec = {
      mark: 'bar',
      data: ['A', 'B'].flatMap((name) => [
        { name, part: 'p', value: 10 },
        { name, part: 'q', value: 15 },
      ]),
      encoding: {
        x: { field: 'name', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
        color: { field: 'part', type: 'nominal' },
      },
      annotations: [at(80)],
    };
    expectInside(compileChart(stacked, size));
  });

  it('take nothing from a line when no row has a value', () => {
    const empty = (annotations: Annotation[]): ChartSpec => ({
      ...trend(annotations),
      data: [{ date: '2022-01-01', value: null }],
    });
    const plain = compileChart(empty([]), size);
    const lined = compileChart(empty([at(400)]), size);
    expect(tickValues(lined, 'y')).toEqual(tickValues(plain, 'y'));
  });
});

describe('authored domains', () => {
  it.each<[string, ScaleConfig]>([
    ['domain', { domain: [20, 36] }],
    ['domainMax', { domainMax: 36 }],
    ['a clamped domain', { domain: [20, 36], clamp: true }],
  ])('%s leaves an outside line undrawn and reported', (_name, scale) => {
    const onWarn = vi.fn();
    const spec = trend([at(30, 'Goal'), at(38)], scale);
    const layout = compileChart(spec, { ...size, onWarn });
    expect(layout.annotations.map((a) => a.specIndex)).toEqual([0]);
    expect(layout.unplacedAnnotations).toEqual([1]);
    expect(onWarn).not.toHaveBeenCalled();
    const found = diagnoseChart(spec, layout).filter((d) => d.code === 'annotations.unplaced');
    expect(found.map((d) => d.path)).toEqual(['/annotations/1']);
    expect(found[0].message).toMatch(
      /^Annotation 2 \("Target"\) is not drawn: 38 is outside the y axis domain/,
    );
  });

  it('move only at the free end', () => {
    const layout = compileChart(trend([at(5), at(90)], { domainMin: 10 }), size);
    expect(layout.unplacedAnnotations).toEqual([0]);
    expect(layout.annotations.map((a) => a.specIndex)).toEqual([1]);
  });

  it('reserve no gutter or lane for an undrawn line', () => {
    const scale: ScaleConfig = { domain: [20, 36] };
    const plain = compileChart(trend([], scale), size);
    const outside: Annotation = { ...at(38), labelPlacement: 'outside' } as Annotation;
    expect(compileChart(trend([outside], scale), size).area).toEqual(plain.area);

    const dated = (annotations: Annotation[]): ChartSpec => {
      const spec = trend(annotations);
      const domain = ['2022-01-01', '2024-01-01'];
      return {
        ...spec,
        encoding: { ...spec.encoding, x: { ...spec.encoding.x!, scale: { domain } } },
      };
    };
    const late: Annotation = { ...across('2030-01-01'), labelPlacement: 'outside' } as Annotation;
    expect(compileChart(dated([late]), size).area).toEqual(compileChart(dated([]), size).area);
  });
});

describe('values with no position', () => {
  it.each([0, -5])('reports %s on a log scale', (value) => {
    const layout = compileChart(trend([at(value)], { type: 'log' }), size);
    expect(layout.annotations).toEqual([]);
    expect(layout.unplacedAnnotations).toEqual([0]);
    expect(layout.axes.y?.ticks.every((tick) => Number.isFinite(tick.position))).toBe(true);
  });

  it('reports a date that does not parse', () => {
    const layout = compileChart(trend([across('someday')]), size);
    expect(layout.annotations).toEqual([]);
    expect(layout.unplacedAnnotations).toEqual([0]);
  });

  it('leaves a normalized stack at 100% and reports the line', () => {
    const spec: ChartSpec = {
      mark: 'bar',
      data: [
        { name: 'A', part: 'p', value: 1 },
        { name: 'A', part: 'q', value: 3 },
      ],
      encoding: {
        x: { field: 'name', type: 'nominal' },
        y: { field: 'value', type: 'quantitative', stack: 'normalize' },
        color: { field: 'part', type: 'nominal' },
      },
      annotations: [at(3)],
    };
    const layout = compileChart(spec, size);
    expect(layout.axes.y?.ticks.at(-1)?.label).toBe('100%');
    expect(layout.unplacedAnnotations).toEqual([0]);
  });
});

describe('axes shared by several specs', () => {
  it('reaches a line on the layer root', () => {
    const spec: LayerSpec = {
      layer: [trend([]), { ...trend([]), mark: 'point' }],
      annotations: [at(90)],
    };
    expectInside(compileLayer(spec, size));
  });

  it.each<[string, boolean, string[]]>([
    ['hidden', false, ['a']],
    ['without values', true, []],
  ])('reaches a line when the first layer is %s', (_name, empty, hiddenSeries) => {
    const layer = (s: string, missing = false): ChartSpec => ({
      mark: 'line',
      data: [20, 28, 35].map((value, x) => ({ x, value: missing ? null : value, s })),
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'value', type: 'quantitative' },
        color: { field: 's', type: 'nominal' },
      },
    });
    const layout = compileLayer(
      { layer: [layer('a', empty), layer('b')], annotations: [at(90)], hiddenSeries },
      size,
    );
    expect(layout.unplacedAnnotations).toEqual([]);
    expectInside(layout);
  });

  it('gives an independent panel without values the domain it has without a line', () => {
    const panels = (annotations: Annotation[]) =>
      compileChart(
        {
          mark: 'line',
          data: ['A', 'B'].flatMap((group) =>
            [20, 35].map((value, x) => ({ group, x, value: group === 'A' ? value : null })),
          ),
          encoding: {
            x: { field: 'x', type: 'quantitative' },
            y: { field: 'value', type: 'quantitative' },
            facet: { field: 'group', type: 'nominal', columns: 2 },
          },
          resolve: { scale: { y: 'independent' } },
          annotations,
        },
        { width: 900, height: 400 },
      ).facet!.panels;
    const ticks = (panel: ReturnType<typeof panels>[number]) =>
      panel.axes.y?.ticks.map((tick) => tick.value);
    const [reached, empty] = panels([at(400)]);
    expect(ticks(reached)?.at(-1)).toBe(400);
    expect(empty.annotations).toEqual([]);
    expect(ticks(empty)).toEqual(ticks(panels([])[1]));
  });

  it('ignores a line a later layer never draws', () => {
    const layers = (annotations: Annotation[]): LayerSpec => ({
      layer: [trend([]), { ...trend(annotations), mark: 'point' }],
    });
    const quiet = { ...size, onWarn: () => {} };
    expect(tickValues(compileLayer(layers([at(400)]), quiet), 'y')).toEqual(
      tickValues(compileLayer(layers([]), quiet), 'y'),
    );
  });

  it.each(['shared', 'independent'] as const)('reaches a line in every %s facet panel', (y) => {
    const spec: ChartSpec = {
      mark: 'line',
      data: ['A', 'B'].flatMap((group, g) =>
        [20, 35].map((value, i) => ({ group, date: `${2022 + i}-01-01`, value: value + g * 5 })),
      ),
      encoding: {
        x: { field: 'date', type: 'temporal' },
        y: { field: 'value', type: 'quantitative' },
        facet: { field: 'group', type: 'nominal', columns: 2 },
      },
      resolve: { scale: { y } },
      annotations: [at(90)],
    };
    const panels = compileChart(spec, { width: 900, height: 400 }).facet?.panels ?? [];
    expect(panels).toHaveLength(2);
    for (const { annotations, area } of panels) {
      expect(annotations).toHaveLength(1);
      const y = annotations[0].line!.start.y;
      expect(y).toBeGreaterThanOrEqual(area.y - 0.5);
      expect(y).toBeLessThanOrEqual(area.y + area.height + 0.5);
    }
  });
});

describe('fitting and messages', () => {
  function fitted(domainMax?: number) {
    return buildPositionalScale(
      { field: 'value', type: 'quantitative', scale: { domainMax, zero: false } },
      [{ value: 20 }, { value: 35 }],
      300,
      0,
      'line',
      'y',
    );
  }

  it('refits only for a reference past the free end', () => {
    const rows = referenceExtentRows(
      [5, 400].map((y) => ({ type: 'refline', y })),
      'y',
      fitted(36),
    );
    expect(rows).toEqual([{ value: 5 }]);
  });

  it('skips a refit for in-domain and invalid lines', () => {
    const rows = referenceExtentRows(
      [20, 30, 35, NaN, 'abc'].map((y) => ({ type: 'refline', y })),
      'y',
      fitted(),
    );
    expect(rows).toEqual([]);
  });

  it('names the line and path of the annotations a breakpoint swaps in', () => {
    const spec: ChartSpec = {
      ...trend([at(30, 'Base')], { domain: [20, 36] }),
      overrides: { compact: { annotations: [at(99, 'Phone')] } },
    };
    const layout = compileChart(spec, { width: 350, height: 400 });
    const found = diagnoseChart(spec, layout).filter((d) => d.code === 'annotations.unplaced');
    expect(found.map(({ path, message }) => [path, message])).toEqual([
      [
        '/overrides/compact/annotations/0',
        'Annotation 1 ("Phone") is not drawn: 99 is outside the y axis domain (20 to 36).',
      ],
    ]);
  });

  it('reports the bounds of a log axis without inversion noise', () => {
    const spec: ChartSpec = {
      mark: 'point',
      data: [
        { x: 1, value: 10 },
        { x: 2, value: 100 },
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'value', type: 'quantitative', scale: { type: 'log', domain: [1, 1000] } },
      },
      annotations: [{ type: 'refline', y: 1500, label: 'Target' }],
    };
    const layout = compileChart(spec, { width: 680, height: 400 });
    const messages = diagnoseChart(spec, layout)
      .filter((d) => d.code === 'annotations.unplaced')
      .map((d) => d.message);
    expect(messages).toEqual([
      'Annotation 1 ("Target") is not drawn: 1500 is outside the y axis domain (1 to 1000).',
    ]);
  });
});
