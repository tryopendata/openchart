import type { ChartLayout, LineMark, PointMark, RectMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileGraph, compileTable } from '../compile';
import { barSpec, lineSpec } from './compile-chart.test-support';

const usRows = [
  { date: '2020-01-01', value: 10, country: 'US' },
  { date: '2021-01-01', value: 40, country: 'US' },
];
const ukRows = [
  { date: '2020-01-01', value: 15, country: 'UK' },
  { date: '2021-01-01', value: 35, country: 'UK' },
];

const lineMarks = (layout: ChartLayout) =>
  layout.marks.filter((mark): mark is LineMark => mark.type === 'line');
const pointMarks = (layout: ChartLayout) =>
  layout.marks.filter((mark): mark is PointMark => mark.type === 'point');
const rectMarks = (layout: ChartLayout) =>
  layout.marks.filter((mark): mark is RectMark => mark.type === 'rect');
/** Each line's series with the rows it draws and the rows its hover points carry. */
const lineSeries = (layout: ChartLayout) =>
  lineMarks(layout).map((mark) => ({
    seriesKey: mark.seriesKey,
    data: mark.data,
    hoverRows: mark.dataPoints?.map((point) => point.datum),
  }));
const legendEntries = (layout: ChartLayout) =>
  'entries' in layout.legend ? layout.legend.entries : [];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('compileChart', () => {
  it('returns a ChartLayout with all required fields populated', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });

    // Chart area has real dimensions within the total viewport
    expect(layout.area.width).toBeGreaterThan(0);
    expect(layout.area.height).toBeGreaterThan(0);
    expect(layout.area.x).toBeGreaterThanOrEqual(0);
    expect(layout.area.y).toBeGreaterThanOrEqual(0);

    // Chrome is resolved with positions
    expect(layout.chrome.topHeight).toBeGreaterThan(0);
    expect(layout.chrome.title?.text).toBe('GDP Growth');

    // Axes have ticks
    expect(layout.axes.x?.ticks.length).toBeGreaterThan(0);
    expect(layout.axes.y?.ticks.length).toBeGreaterThan(0);

    // Marks were produced by the registered renderer
    expect(layout.marks.length).toBeGreaterThan(0);

    // Annotations array exists (empty for this spec since none were specified)
    expect(layout.annotations).toEqual([]);

    // Legend is auto-suppressed for line charts with endpoint labels
    expect(layout.legend.entries.length).toBe(0);

    // Tooltip descriptors is a Map (may or may not have entries depending on marks)
    expect(layout.tooltipDescriptors).toBeInstanceOf(Map);

    // Accessibility metadata is populated
    expect(layout.a11y.altText.length).toBeGreaterThan(0);
    expect(layout.a11y.role).toBe('img');

    // Theme is resolved with actual color values (transparent so the host shows through)
    expect(layout.theme.colors.background).toBe('transparent');
    expect(layout.theme.colors.categorical.length).toBeGreaterThan(0);

    // Dimensions match the input
    expect(layout.dimensions).toEqual({ width: 600, height: 400 });
  });

  it('has correct total dimensions', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.dimensions.width).toBe(600);
    expect(layout.dimensions.height).toBe(400);
  });

  it('chart area fits within total dimensions', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.area.x).toBeGreaterThan(0);
    expect(layout.area.y).toBeGreaterThan(0);
    expect(layout.area.x + layout.area.width).toBeLessThan(600);
    expect(layout.area.y + layout.area.height).toBeLessThan(400);
  });

  it('chrome title and subtitle are resolved with correct text and positions', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.chrome.topHeight).toBeGreaterThan(0);

    // Title
    expect(layout.chrome.title!.text).toBe('GDP Growth');
    expect(layout.chrome.title!.x).toBeGreaterThanOrEqual(0);
    expect(layout.chrome.title!.y).toBeGreaterThan(0);
    expect(layout.chrome.title!.maxWidth).toBeGreaterThan(0);
    expect(layout.chrome.title!.style.fontSize).toBeGreaterThan(0);

    // Subtitle
    expect(layout.chrome.subtitle!.text).toBe('US vs UK over time');
    expect(layout.chrome.subtitle!.y).toBeGreaterThan(layout.chrome.title!.y);
  });

  it('bottom chrome source is resolved with text and position', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.chrome.bottomHeight).toBeGreaterThan(0);
    expect(layout.chrome.source!.text).toBe('World Bank');
    expect(layout.chrome.source!.x).toBeGreaterThanOrEqual(0);
    expect(layout.chrome.source!.y).toBeGreaterThan(0);
    expect(layout.chrome.source!.style.fontSize).toBeGreaterThan(0);
  });

  it('emits bottomAnchorY below the chart area', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.chrome.bottomAnchorY).toBeDefined();
    expect(layout.chrome.bottomAnchorY).toBeGreaterThanOrEqual(layout.area.y + layout.area.height);
  });

  it('has axes with ticks and valid positions for a line chart', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });

    // X axis
    const xTicks = layout.axes.x!.ticks;
    expect(xTicks.length).toBeGreaterThan(0);
    for (const tick of xTicks) {
      expect(tick.position).toBeGreaterThanOrEqual(0);
      // Data spans 2020-01-01..2021-01-01, so every temporal label names one of those years.
      expect(tick.label).toMatch(/\b202[01]\b/);
    }

    // Y axis
    const yTicks = layout.axes.y!.ticks;
    expect(yTicks.length).toBeGreaterThan(0);
    for (const tick of yTicks) {
      expect(tick.position).toBeGreaterThanOrEqual(0);
      expect(tick.label).toBe(String(tick.value));
    }

    // Axes have start and end points
    expect(layout.axes.x!.start.x).toBeLessThan(layout.axes.x!.end.x);
    expect(layout.axes.y!.start.y).not.toBe(layout.axes.y!.end.y);
  });

  it('has a legend when color encoding is present and legend forced on', () => {
    const layout = compileChart(
      { ...lineSpec, legend: { show: true } },
      { width: 600, height: 400 },
    );
    expect(legendEntries(layout).map((entry) => [entry.label, entry.active])).toEqual([
      ['US', true],
      ['UK', true],
    ]);
  });

  it('legend entries have colors and shapes', () => {
    // Endpoint labels replace the legend by default, so turn them off to get entries.
    const layout = compileChart(
      { ...lineSpec, endpointLabels: false },
      { width: 600, height: 400 },
    );
    expect(layout.legend.entries.map((e) => e.label)).toEqual(['US', 'UK']);
    const strokes = new Map(
      layout.marks.flatMap((m) => (m.type === 'line' ? [[m.seriesKey, m.stroke] as const] : [])),
    );
    for (const entry of layout.legend.entries) {
      // Swatch color is the series' line color; line series get line swatches.
      expect(entry.color).toBe(strokes.get(entry.label));
      expect(entry.shape).toBe('line');
    }
  });

  it('legend position is "top" at full width', () => {
    const layout = compileChart(lineSpec, { width: 800, height: 400 });
    expect(layout.legend.position).toBe('top');
  });

  it('legend position is "top" at compact width', () => {
    const layout = compileChart(lineSpec, { width: 320, height: 400 });
    expect(layout.legend.position).toBe('top');
  });

  it('honors an explicit right legend at full width', () => {
    // The responsive default is 'top' everywhere now; 'right' is opt-in.
    const layout = compileChart(
      { ...lineSpec, legend: { position: 'right' } },
      { width: 800, height: 400 },
    );
    expect(layout.legend.position).toBe('right');
  });

  it('aligns the top legend left edge to the plot area, not the container edge', () => {
    // A y-axis title + numeric ticks reserves a left gutter, pushing the plot
    // area right of the container padding. The top legend should start at the
    // plot's left edge (above the y-axis guide), not flush against the container.
    const layout = compileChart(
      {
        ...lineSpec,
        encoding: {
          ...lineSpec.encoding,
          y: { field: 'value', type: 'quantitative' as const, axis: { title: 'GDP ($B)' } },
        },
        legend: { position: 'top' as const, show: true },
      },
      { width: 360, height: 400 },
    );
    expect(layout.legend.position).toBe('top');
    expect(layout.legend.entries.length).toBeGreaterThan(0);
    // Plot area is inset from the container by the y-axis gutter.
    expect(layout.area.x).toBeGreaterThan(0);
    // Legend left edge now matches the plot left edge (within a pixel).
    expect(layout.legend.bounds.x).toBeCloseTo(layout.area.x, 0);
    // And the legend never paints past the container's right padding edge.
    // Default theme spacing.padding is 20.
    expect(layout.legend.bounds.x + layout.legend.bounds.width).toBeLessThanOrEqual(360 - 20 + 0.5);
  });

  it('produces line marks with dataPoints (no PointMarks by default)', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });

    // One line per series, each drawing and hovering exactly its own rows.
    expect(lineSeries(layout)).toEqual([
      { seriesKey: 'US', data: usRows, hoverRows: usRows },
      { seriesKey: 'UK', data: ukRows, hoverRows: ukRows },
    ]);
    // Default: no PointMarks (voronoi overlay handles tooltips)
    expect(layout.marks.map((mark) => mark.type)).toEqual(['line', 'line']);

    for (const mark of lineMarks(layout)) {
      expect(mark.points).toHaveLength(2);
      expect(mark.stroke).toMatch(/^#[0-9a-f]{6}$/i);
      expect(mark.strokeWidth).toBeGreaterThan(0);
    }
    // Each series gets its own palette slot.
    expect(new Set(lineMarks(layout).map((mark) => mark.stroke)).size).toBe(2);
  });

  it('produces PointMarks when mark.point is true', () => {
    const specWithPoints = { ...lineSpec, mark: { type: 'line' as const, point: true as const } };
    const layout = compileChart(specWithPoints, { width: 600, height: 400 });

    // One dot per row, keyed by its series and date and carrying that row.
    expect(pointMarks(layout).map((mark) => [mark.key, mark.data])).toEqual([
      ['US|2020-01-01', usRows[0]],
      ['US|2021-01-01', usRows[1]],
      ['UK|2020-01-01', ukRows[0]],
      ['UK|2021-01-01', ukRows[1]],
    ]);
  });

  it('produces PointMarks on a multi-series area when mark.point is true', () => {
    // Multi-series areas derive their lines from area tops, which bypasses the
    // line renderer's point emission. mark.point must still place dots.
    const areaSpec = {
      ...lineSpec,
      mark: { type: 'area' as const, point: true as const },
    };
    const layout = compileChart(areaSpec, { width: 600, height: 400 });

    const areaMarks = layout.marks.filter((m) => m.type === 'area');
    expect(areaMarks.length).toBe(2); // US + UK
    // One point per data row across both series (2 points x 2 series), each on its own row.
    const dots = pointMarks(layout);
    expect(dots.map((dot) => dot.data)).toEqual([...usRows, ...ukRows]);
    for (const dot of dots) expect(dot.r).toBeGreaterThan(0);
  });

  it('does not produce PointMarks on a multi-series area by default', () => {
    const areaSpec = { ...lineSpec, mark: 'area' as const };
    const layout = compileChart(areaSpec, { width: 600, height: 400 });

    const pointMarks = layout.marks.filter((m) => m.type === 'point');
    expect(pointMarks.length).toBe(0);
  });

  it('includes accessibility metadata with meaningful content', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.a11y.altText).toContain('Line chart');
    expect(layout.a11y.altText).toContain('GDP Growth');
    expect(layout.a11y.role).toBe('img');
    expect(layout.a11y.dataTableFallback.length).toBeGreaterThan(0);
    // With marks present, keyboard navigation should be enabled
    expect(layout.a11y.keyboardNavigable).toBe(true);
    // No author opt-out by default
    expect(layout.a11y.hidden).toBeUndefined();
  });

  it('caps the a11y table and reports totalRows when data exceeds the cap', () => {
    const spec = {
      mark: 'point' as const,
      data: Array.from({ length: 1500 }, (_, i) => ({ x: i, y: i * 2 })),
      encoding: {
        x: { field: 'x', type: 'quantitative' as const },
        y: { field: 'y', type: 'quantitative' as const },
      },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(layout.a11y.dataTableFallback.length - 1).toBe(1000);
    expect(layout.a11y.totalRows).toBe(1500);
  });

  it('omits totalRows when the a11y table was not truncated', () => {
    const layout = compileChart(lineSpec, { width: 600, height: 400 });
    expect(layout.a11y.totalRows).toBeUndefined();
  });

  it('a11y.description replaces the auto-generated alt text', () => {
    const spec = { ...lineSpec, a11y: { description: 'GDP growth for US and UK, 2020 to 2021.' } };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(layout.a11y.altText).toBe('GDP growth for US and UK, 2020 to 2021.');
  });

  it('top-level description (VL alias) replaces the auto-generated alt text', () => {
    const spec = { ...lineSpec, description: 'Two-country GDP comparison.' };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(layout.a11y.altText).toBe('Two-country GDP comparison.');
  });

  it('a11y.description wins over the top-level description', () => {
    const spec = {
      ...lineSpec,
      description: 'Alias text',
      a11y: { description: 'Canonical text' },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(layout.a11y.altText).toBe('Canonical text');
  });

  it('a11y.hidden flows into the layout metadata', () => {
    const spec = { ...lineSpec, a11y: { hidden: true } };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(layout.a11y.hidden).toBe(true);
  });

  it('produces different strategies at different widths', () => {
    const narrow = compileChart(lineSpec, { width: 320, height: 400 });
    const wide = compileChart(lineSpec, { width: 800, height: 400 });

    // Legend position is uniform ('top') across breakpoints now, so the
    // width-sensitive difference shows up in the plot area instead.
    expect(narrow.legend.position).toBe('top');
    expect(wide.legend.position).toBe('top');
    expect(wide.area.width).toBeGreaterThan(narrow.area.width);
  });

  it('dark mode adapts the theme colors', () => {
    const light = compileChart(lineSpec, { width: 600, height: 400 });
    const dark = compileChart(lineSpec, { width: 600, height: 400, darkMode: true });

    expect(light.theme.isDark).toBe(false);
    expect(dark.theme.isDark).toBe(true);
    // Both modes preserve transparent background — dark mode swaps text/axis/gridline
    // colors but keeps transparency so the host surface shows through.
    expect(dark.theme.colors.background).toBe('transparent');
    expect(light.theme.colors.background).toBe('transparent');
    // Dark mode text should be light, light mode text should be dark
    expect(dark.theme.colors.text).not.toBe(light.theme.colors.text);
  });

  it('compiles a bar chart with rect marks and both axes', () => {
    const layout = compileChart(barSpec, { width: 600, height: 400 });

    // Bar charts produce one rect per row, in data order, carrying that row.
    expect(layout.marks.map((mark) => mark.type)).toEqual(['rect', 'rect', 'rect']);
    const bars = rectMarks(layout);
    expect(bars.map((bar) => bar.data)).toEqual(barSpec.data);
    for (const bar of bars) {
      expect(bar.height).toBeGreaterThan(0);
      expect(bar.fill).toMatch(/^#[0-9a-f]{6}$/i);
    }
    // Lengths follow the values 10, 30 and 20 from a zero baseline.
    const [a, b, c] = bars.map((bar) => bar.width);
    expect(b / a).toBeCloseTo(3, 6);
    expect(c / a).toBeCloseTo(2, 6);
    // Single series: every bar shares one fill.
    expect(new Set(bars.map((bar) => bar.fill)).size).toBe(1);

    // Both axes should be present with ticks
    expect(layout.axes.x!.ticks.length).toBeGreaterThan(0);
    expect(layout.axes.y!.ticks.length).toBe(3); // A, B, C
  });

  it('bar chart y-axis labels match the nominal field values', () => {
    const layout = compileChart(barSpec, { width: 600, height: 400 });
    expect(layout.axes.y!.ticks.map((t) => t.label)).toEqual(['A', 'B', 'C']);
  });

  it('throws on invalid spec', () => {
    expect(() => compileChart({ type: 'bogus' }, { width: 600, height: 400 })).toThrow(
      'Invalid spec:\n/type: Spec error: type "bogus" is not a spec type',
    );
  });

  it('throws if a table spec is passed', () => {
    expect(() =>
      compileChart(
        { type: 'table', data: [{ a: 1 }], columns: [{ key: 'a' }] },
        { width: 600, height: 400 },
      ),
    ).toThrow('compileTable');
  });

  // ---------------------------------------------------------------------------
  // hiddenSeries
  // ---------------------------------------------------------------------------

  it('hiddenSeries filters out data for hidden series from marks', () => {
    const spec = {
      ...lineSpec,
      hiddenSeries: ['UK'],
      legend: { show: true },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });

    // With UK hidden, the only line is US, drawing and hovering exactly the US rows.
    expect(layout.marks.map((mark) => mark.type)).toEqual(['line']);
    expect(lineSeries(layout)).toEqual([{ seriesKey: 'US', data: usRows, hoverRows: usRows }]);

    // The legend keeps both series so UK can be toggled back: US on, UK dimmed.
    expect(legendEntries(layout).map((entry) => [entry.label, entry.active])).toEqual([
      ['US', true],
      ['UK', false],
    ]);
  });

  it('hiddenSeries with all series hidden produces no marks', () => {
    const spec = {
      ...lineSpec,
      hiddenSeries: ['US', 'UK'],
    };
    const layout = compileChart(spec, { width: 600, height: 400 });
    // No data left means no marks
    expect(layout.marks.length).toBe(0);
  });

  it('hiddenSeries with empty array behaves normally', () => {
    const spec = {
      ...lineSpec,
      hiddenSeries: [],
    };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(lineSeries(layout)).toEqual([
      { seriesKey: 'US', data: usRows, hoverRows: usRows },
      { seriesKey: 'UK', data: ukRows, hoverRows: ukRows },
    ]);
    expect(layout.marks).toEqual(compileChart(lineSpec, { width: 600, height: 400 }).marks);
  });

  it('hiddenSeries keeps remaining series on their original palette colors', () => {
    // Regression: filtering renderData by hiddenSeries used to shrink the
    // ordinal color scale's domain, which shifted every visible series down
    // one palette index.
    type LineLike = { type: string; seriesKey?: string; stroke?: string };
    const findStroke = (marks: { type: string }[], series: string) =>
      (marks.find((m) => m.type === 'line' && (m as LineLike).seriesKey === series) as LineLike)
        ?.stroke;

    const baseline = compileChart({ ...lineSpec, hiddenSeries: [] }, { width: 600, height: 400 });
    const baselineUS = findStroke(baseline.marks, 'US');
    const baselineUK = findStroke(baseline.marks, 'UK');
    expect(baselineUS).toBeTruthy();
    expect(baselineUK).toBeTruthy();

    // Hide UK → US should keep its color.
    const ukHidden = compileChart(
      { ...lineSpec, hiddenSeries: ['UK'] },
      { width: 600, height: 400 },
    );
    expect(findStroke(ukHidden.marks, 'US')).toBe(baselineUS);

    // Hide US → UK should keep its color (reverse direction).
    const usHidden = compileChart(
      { ...lineSpec, hiddenSeries: ['US'] },
      { width: 600, height: 400 },
    );
    expect(findStroke(usHidden.marks, 'UK')).toBe(baselineUK);
  });

  it('hiddenSeries keeps middle-of-N series colors stable in 3-series charts', () => {
    // Pre-fix bug shifted EVERY series after the hidden one — a 2-series
    // case only proves shift-by-one. A 3-series case where the middle is
    // hidden proves the late series doesn't drift either.
    type LineLike = { type: string; seriesKey?: string; stroke?: string };
    const findStroke = (marks: { type: string }[], series: string) =>
      (marks.find((m) => m.type === 'line' && (m as LineLike).seriesKey === series) as LineLike)
        ?.stroke;

    const threeSeriesSpec = {
      mark: 'line' as const,
      data: [
        { date: '2020-01-01', value: 10, country: 'US' },
        { date: '2021-01-01', value: 40, country: 'US' },
        { date: '2020-01-01', value: 15, country: 'UK' },
        { date: '2021-01-01', value: 35, country: 'UK' },
        { date: '2020-01-01', value: 12, country: 'JP' },
        { date: '2021-01-01', value: 38, country: 'JP' },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' as const },
        y: { field: 'value', type: 'quantitative' as const },
        color: { field: 'country', type: 'nominal' as const },
      },
    };

    const baseline = compileChart(threeSeriesSpec, { width: 600, height: 400 });
    const baselineUS = findStroke(baseline.marks, 'US');
    const baselineJP = findStroke(baseline.marks, 'JP');

    // Hide the middle series.
    const ukHidden = compileChart(
      { ...threeSeriesSpec, hiddenSeries: ['UK'] },
      { width: 600, height: 400 },
    );
    expect(findStroke(ukHidden.marks, 'US')).toBe(baselineUS); // first stays
    expect(findStroke(ukHidden.marks, 'JP')).toBe(baselineJP); // last doesn't shift up
  });

  // ---------------------------------------------------------------------------
  // scale.clip
  // ---------------------------------------------------------------------------

  it('scale.clip filters data rows outside the y-axis domain', () => {
    const spec = {
      mark: 'point' as const,
      data: [
        { x: 1, y: 5 },
        { x: 2, y: 15 },
        { x: 3, y: 25 },
        { x: 4, y: 35 },
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative' as const },
        y: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { domain: [10, 30] as [number, number], clip: true },
        },
      },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });

    // Only y=15 and y=25 remain (y=5 and y=35 are outside [10,30])
    expect(pointMarks(layout).map((mark) => mark.data)).toEqual([
      { x: 2, y: 15 },
      { x: 3, y: 25 },
    ]);
  });

  it('scale.clip filters data rows outside the x-axis domain', () => {
    const spec = {
      mark: 'point' as const,
      data: [
        { x: 1, y: 10 },
        { x: 5, y: 20 },
        { x: 10, y: 30 },
        { x: 15, y: 40 },
      ],
      encoding: {
        x: {
          field: 'x',
          type: 'quantitative' as const,
          scale: { domain: [3, 12] as [number, number], clip: true },
        },
        y: { field: 'y', type: 'quantitative' as const },
      },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });

    // Only x=5 and x=10 remain
    expect(pointMarks(layout).map((mark) => mark.data)).toEqual([
      { x: 5, y: 20 },
      { x: 10, y: 30 },
    ]);
  });

  it('scale.clip=false does not filter data even with domain set', () => {
    const spec = {
      mark: 'point' as const,
      data: [
        { x: 1, y: 5 },
        { x: 2, y: 15 },
        { x: 3, y: 25 },
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative' as const },
        y: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { domain: [10, 20] as [number, number], clip: false },
        },
      },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });

    // All 3 points are still present (clip is false)
    expect(pointMarks(layout).map((mark) => mark.data)).toEqual(spec.data);
  });
});

describe('compileTable', () => {
  it('returns a valid TableLayout with resolved columns and rows', () => {
    const layout = compileTable(
      {
        type: 'table',
        data: [{ name: 'Alice', age: 30 }],
        columns: [{ key: 'name' }, { key: 'age' }],
        chrome: { title: 'People' },
      },
      { width: 600, height: 400 },
    );

    // Chrome title is resolved
    expect(layout.chrome.title!.text).toBe('People');
    expect(layout.chrome.topHeight).toBeGreaterThan(0);

    // Columns are resolved with labels and widths
    expect(layout.columns).toHaveLength(2);
    expect(layout.columns[0].key).toBe('name');
    // No authored label: the column key is the header.
    expect(layout.columns[0].label).toBe('name');
    expect(layout.columns[0].width).toBeGreaterThan(0);
    expect(layout.columns[1].key).toBe('age');

    // Rows contain formatted cell values
    expect(layout.rows).toHaveLength(1);
    expect(layout.rows[0].cells).toHaveLength(2);
    expect(layout.rows[0].cells[0].formattedValue).toBe('Alice');
    expect(layout.rows[0].cells[1].formattedValue).toBe('30');

    // Accessibility caption includes the title
    expect(layout.a11y.caption).toContain('People');

    // Theme is resolved
    expect(layout.theme.isDark).toBe(false);
    expect(layout.theme.colors.background).toBe('transparent');
  });

  it('throws if a chart spec is passed', () => {
    expect(() => compileTable(lineSpec, { width: 600, height: 400 })).toThrow('compileChart');
  });
});

describe('compileGraph', () => {
  it('returns a valid GraphCompilation for a graph spec', () => {
    const result = compileGraph(
      {
        type: 'graph',
        nodes: [{ id: 'a' }],
        edges: [],
      },
      { width: 600, height: 400 },
    );
    expect(result.nodes).toHaveLength(1);
    expect(result.edges).toHaveLength(0);
    expect(result.dimensions).toEqual({ width: 600, height: 400 });
  });

  it('throws for non-graph specs', () => {
    expect(() =>
      compileGraph(
        {
          mark: 'point',
          data: [{ x: 1, y: 2 }],
          encoding: {
            x: { field: 'x', type: 'quantitative' },
            y: { field: 'y', type: 'quantitative' },
          },
        },
        { width: 600, height: 400 },
      ),
    ).toThrow('compileGraph received a non-graph spec');
  });
});
