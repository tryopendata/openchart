import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { CompileOptions } from '@opendata-ai/openchart-engine';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderChartSVG } from '../svg-renderer';

// End-to-end coverage for chromeLayout: 'grow'. The engine grows the layout
// height, but the value that matters to a viewer is the rendered SVG's size.
// These tests drive compileChart -> renderChartSVG -> real SVG DOM so a
// regression that drops the grown height before the renderer (the exact failure
// mode this feature shipped with) is caught, not just the internal layout math.

const OPTS: CompileOptions = { width: 340, height: 500 };

// A long title that wraps to several lines on a narrow container, so the chrome
// height is a meaningful fraction of the budget.
const longTitleSpec: ChartSpec = {
  mark: 'bar',
  data: [
    { r: 'A', p: 16 },
    { r: 'B', p: 41 },
    { r: 'C', p: 73 },
    { r: 'D', p: 84 },
  ],
  encoding: {
    x: { field: 'r', type: 'nominal' },
    y: { field: 'p', type: 'quantitative' },
  },
  chrome: {
    title:
      'A long headline that wraps to several lines on a narrow phone viewport and would compress the plot',
    subtitle: 'A supporting subtitle line that also wraps in the narrow layout here',
  },
};

function renderHeight(spec: ChartSpec, opts: CompileOptions): number {
  const container = createContainer();
  const layout = compileChart(spec, opts);
  const svg = renderChartSVG(layout, container);
  const viewBox = svg.getAttribute('viewBox');
  // viewBox is "0 0 <width> <height>"; the fourth token is the rendered height.
  return Number(viewBox!.split(' ')[3]);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('chromeLayout: grow (rendered SVG)', () => {
  it('renders a taller SVG than subtract for spec-level grow', () => {
    const subtract = renderHeight(longTitleSpec, OPTS);
    const grow = renderHeight({ ...longTitleSpec, chromeLayout: 'grow' }, OPTS);

    expect(subtract).toBe(500);
    expect(grow).toBeGreaterThan(subtract);
  });

  it('renders a taller SVG than subtract for option-level grow', () => {
    const subtract = renderHeight(longTitleSpec, OPTS);
    const grow = renderHeight(longTitleSpec, { ...OPTS, chromeLayout: 'grow' });

    expect(grow).toBeGreaterThan(subtract);
  });

  it('is a no-op when chromeLayout is omitted (default subtract)', () => {
    const omitted = renderHeight(longTitleSpec, OPTS);
    const explicit = renderHeight({ ...longTitleSpec, chromeLayout: 'subtract' }, OPTS);

    expect(omitted).toBe(explicit);
    expect(omitted).toBe(500);
  });
});

it('auto-height notes do not consume the top legend allowance', async () => {
  const { createAutoHeightContainer } = await import('../__test-fixtures__/dom');
  const { createChart } = await import('../mount');
  const spec: ChartSpec = {
    mark: 'point',
    chromeLayout: 'grow',
    animation: false,
    data: [
      { x: 0, y: 0, s: 'A' },
      { x: 10, y: 10, s: 'B' },
    ],
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      color: { field: 's', type: 'nominal' },
    },
    chrome: { title: 'Title' },
    legend: { position: 'top' },
  };
  const chart = createChart(createAutoHeightContainer(390), spec);
  const before = chart.layout;
  // Callouts crowded together on a phone-width plot fold into numbered notes.
  chart.update({
    ...spec,
    responsive: { autoThin: true },
    annotations: [2, 3, 4, 5, 6, 7].map((x) => ({
      type: 'text' as const,
      id: `note-${x}`,
      x,
      y: x,
      text: `A long explanatory callout at ${x}`,
    })),
  });
  const after = chart.layout;
  expect(after.chrome.footnotes?.length).toBeGreaterThan(0);
  expect(after.area.height).toBeCloseTo(before.area.height, 5);
  expect(after.dimensions.height - before.dimensions.height).toBeCloseTo(
    after.chrome.noteBandHeight!,
    5,
  );
  chart.destroy();
});

it('auto-height facets consume engine growth once across updates', async () => {
  const { createAutoHeightContainer } = await import('../__test-fixtures__/dom');
  const { createChart } = await import('../mount');
  const spec: ChartSpec = {
    mark: 'point',
    chromeLayout: 'grow',
    animation: false,
    data: Array.from({ length: 6 }, (_, group) => [
      { x: 0, y: 0, group: String(group) },
      { x: 10, y: 10, group: String(group) },
    ]).flat(),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
      facet: { field: 'group', type: 'nominal', columns: 1 },
    },
    chrome: { title: 'Six panels' },
  };
  const expected = compileChart(spec, { width: 390, height: 400 });
  const chart = createChart(createAutoHeightContainer(390), spec);
  expect(chart.layout.dimensions.height).toBeCloseTo(expected.dimensions.height);
  const initial = chart.layout.dimensions.height;
  chart.update(spec);
  expect(chart.layout.dimensions.height).toBe(initial);
  chart.destroy();
});

it.each([
  undefined,
  'grow',
  'subtract',
] as const)('auto-height facets give back a hidden x axis (chromeLayout %s)', async (chromeLayout) => {
  const { createAutoHeightContainer } = await import('../__test-fixtures__/dom');
  const { createChart } = await import('../mount');
  const heightWith = (axis: boolean) => {
    const spec: ChartSpec = {
      mark: 'bar',
      animation: false,
      ...(chromeLayout ? { chromeLayout } : {}),
      data: ['A', 'B', 'C', 'D', 'E', 'F'].flatMap((country, i) =>
        ['Coal', 'Gas', 'Nuclear'].map((source, j) => ({ country, source, share: 10 + i + j })),
      ),
      encoding: {
        y: { field: 'source', type: 'nominal' },
        x: { field: 'share', type: 'quantitative', ...(axis ? {} : { axis: false }) },
        facet: { field: 'country', type: 'nominal', columns: 2 },
      },
      chrome: { title: 'Test title', source: 'Source: test' },
    };
    const chart = createChart(createAutoHeightContainer(800), spec);
    const { dimensions, facet } = chart.layout;
    chart.destroy();
    // The engine grows the grid to its panel minimum; the mount adds nothing on top.
    for (const panel of facet!.panels) expect(panel.area.height).toBeCloseTo(100);
    return dimensions.height;
  };
  // Only the bottom row draws the shared x axis, so hiding it saves that one band.
  expect(heightWith(false)).toBeLessThan(heightWith(true));
});

it('reserves the note band in edit mode so an edit never resizes the figure', async () => {
  const { createChart } = await import('../mount');
  const spec: ChartSpec = {
    mark: 'point',
    animation: false,
    data: [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ],
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
    },
    annotations: [
      { type: 'text', id: 'a', x: 1, y: 1, text: 'One', responsive: false },
      { type: 'text', id: 'b', x: 8, y: 8, text: 'Two', responsive: false },
    ],
  };
  const reading = createChart(createContainer(600, 400), spec);
  const editing = createChart(createContainer(600, 400), spec, { onEdit: () => {} });
  expect(reading.layout.chrome.noteBandHeight).toBeUndefined();
  expect(reading.layout.dimensions.height).toBe(400);
  expect(editing.layout.chrome.noteBandHeight).toBeGreaterThan(0);
  expect(editing.layout.dimensions.height).toBeCloseTo(
    400 + editing.layout.chrome.noteBandHeight!,
    5,
  );
  expect(editing.layout.area).toEqual(reading.layout.area);
  reading.destroy();
  editing.destroy();
});

it('exports an edit-mode chart without its empty note reserve', async () => {
  const { createChart } = await import('../mount');
  const spec: ChartSpec = {
    mark: 'point',
    animation: false,
    data: [
      { x: 0, y: 0 },
      { x: 10, y: 10 },
    ],
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
    },
    annotations: [
      { type: 'text', id: 'a', x: 1, y: 1, text: 'One', responsive: false },
      { type: 'text', id: 'b', x: 8, y: 8, text: 'Two', responsive: false },
    ],
  };
  const height = (svg: string) => Number(/viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(svg)?.[1]);
  const reading = createChart(createContainer(600, 400), spec);
  const editing = createChart(createContainer(600, 400), spec, { onEdit: () => {} });
  expect(editing.layout.chrome.noteBandHeight).toBeGreaterThan(0);
  expect(height(editing.export('svg'))).toBe(height(reading.export('svg')));
  expect(height(editing.export('svg'))).toBe(400);
  reading.destroy();
  editing.destroy();
});

it('keeps no note reserve when seriesSearch turns edit gestures off', async () => {
  const { createChart } = await import('../mount');
  const spec: ChartSpec = {
    mark: 'line',
    animation: false,
    seriesSearch: true,
    data: ['A', 'B', 'C'].flatMap((s, i) => [
      { x: '2020-01-01', y: i, s },
      { x: '2021-01-01', y: 10 + i, s },
    ]),
    encoding: {
      x: { field: 'x', type: 'temporal' },
      y: { field: 'y', type: 'quantitative' },
      color: { field: 's', type: 'nominal' },
    },
    annotations: [
      { type: 'text', id: 'a', x: '2020-03-01', y: 1, text: 'One', responsive: false },
      { type: 'text', id: 'b', x: '2020-09-01', y: 8, text: 'Two', responsive: false },
    ],
  };
  const warn = console.warn;
  console.warn = () => {};
  const editing = createChart(createContainer(600, 400), spec, { onEdit: () => {} });
  console.warn = warn;
  expect(editing.layout.chrome.noteBandHeight).toBeUndefined();
  editing.destroy();
});
