import type { Encoding } from '@opendata-ai/openchart-core';
import { maxRotatedLabelWidth, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeAxes } from '../layout/axes';
import { computeScales } from '../layout/scales';
import { chartArea, fullStrategy, lineSpec, minimalStrategy, theme } from './axes.test-support';

// ---------------------------------------------------------------------------
// Text-aware tick density integration tests
// ---------------------------------------------------------------------------

describe('text-aware tick density', () => {
  it('produces fewer x-axis ticks in narrow charts', () => {
    const narrowArea = { x: 50, y: 50, width: 200, height: 300 };
    const wideArea = { x: 50, y: 50, width: 800, height: 300 };

    const scalesNarrow = computeScales(lineSpec, narrowArea, lineSpec.data);
    const scalesWide = computeScales(lineSpec, wideArea, lineSpec.data);

    const axesNarrow = computeAxes(scalesNarrow, narrowArea, fullStrategy, theme);
    const axesWide = computeAxes(scalesWide, wideArea, fullStrategy, theme);

    expect(axesNarrow.x!.ticks.length).toBeLessThanOrEqual(axesWide.x!.ticks.length);
  });

  it('still thins x-axis ticks when tickCount is set but D3 overshoots', () => {
    const narrowArea = { x: 50, y: 50, width: 200, height: 300 };
    const specWithTickCount: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { tickCount: 8 } },
        y: { field: 'value', type: 'quantitative' },
      },
    };

    const scales = computeScales(specWithTickCount, narrowArea, specWithTickCount.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme);

    // tickCount is advisory for D3 - if it overshoots, thinning still applies
    // to prevent overlap. The result should still have ticks, just not more
    // than the narrow area can display without overlap.
    expect(axes.x!.ticks.length).toBeGreaterThan(0);
  });

  it('does not thin x-axis ticks when explicit values are set', () => {
    const narrowArea = { x: 50, y: 50, width: 200, height: 300 };
    const specWithValues: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: {
          field: 'date',
          type: 'temporal',
          axis: { values: ['2020-01-01', '2021-01-01', '2022-01-01'] },
        },
        y: { field: 'value', type: 'quantitative' },
      },
    };

    const scales = computeScales(specWithValues, narrowArea, specWithValues.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme);

    // Explicit values should be preserved exactly as specified
    expect(axes.x!.ticks.length).toBe(3);
  });

  it('positions and formats explicit years and epoch ticks consistently with ISO dates', () => {
    const area = { x: 50, y: 50, width: 500, height: 300 };
    const ticks = (values: (string | number)[]) => {
      const spec: NormalizedChartSpec = {
        ...lineSpec,
        encoding: {
          ...lineSpec.encoding,
          x: { field: 'date', type: 'temporal', axis: { values, format: '%Y' } },
        },
      };
      return computeAxes(computeScales(spec, area, spec.data), area, fullStrategy, theme).x!.ticks;
    };
    const [start, middle, end] = ticks(['2020-01-01', '2021-01-01', '2022-01-01']);
    expect(ticks([2020, Date.UTC(2021, 0, 1), 'bad-date', '2022-01-01'])).toEqual([
      { ...start, value: 2020, label: '2020' },
      { ...middle, value: Date.UTC(2021, 0, 1), label: '2021' },
      end,
    ]);
  });

  it('band scale shows all categories regardless of width', () => {
    const categories = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'];
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: (i + 1) * 10 })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };

    const narrowArea = { x: 50, y: 50, width: 200, height: 300 };
    const scales = computeScales(barSpec, narrowArea, barSpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme);

    // Band scales show all categories (auto-rotation handles overlap instead)
    expect(axes.x!.ticks.length).toBe(categories.length);
  });

  it('keeps all band labels when one label is much wider (no decimation)', () => {
    // Regression: 5 rotated year labels where "2026 (to wk 17)" is much wider
    // than the others. Label width cannot cause rotated-label collisions
    // (parallel ribbons — see ./layout/axes/rotation), so every label is kept.
    // The old span-based thinning dropped "2023" and "2025" here.
    const categories = ['2022', '2023', '2024', '2025', '2026 (to wk 17)'];
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: (i + 1) * 10 })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };

    // measureText reports the wide label as genuinely wide and the year labels
    // as narrow, matching real glyph metrics.
    const measure = (text: string) => ({
      width: text.length * 8,
      height: 12,
    });

    // Narrow area (280px) forces -45° rotation. Every label survives — the
    // ~47px step separates the diagonal ribbons by far more than a line height.
    const narrowArea = { x: 50, y: 50, width: 280, height: 300 };
    const narrowScales = computeScales(barSpec, narrowArea, barSpec.data);
    const narrowAxes = computeAxes(narrowScales, narrowArea, fullStrategy, theme, measure);
    expect(narrowAxes.x!.tickAngle).toBe(-45);
    expect(narrowAxes.x!.ticks.map((t) => t.label)).toEqual(categories);

    // Wider area (500px) has room for every label — none are thinned.
    const wideArea = { x: 50, y: 50, width: 500, height: 300 };
    const wideScales = computeScales(barSpec, wideArea, barSpec.data);
    const wideAxes = computeAxes(wideScales, wideArea, fullStrategy, theme, measure);
    expect(wideAxes.x!.ticks.length).toBe(categories.length);
  });

  it('keeps a short neighbor beside a wide final label at phone width', () => {
    // Regression (mobile): "2025" beside "2026 (to wk 17)" at ~300px. Two
    // earlier span-model revisions dropped "2025" here (once via minGap
    // comfort padding, once via a genuine 1-D span overlap at larger fonts)
    // even though the rendered -45° diagonals never touch.
    const categories = ['2022', '2023', '2024', '2025', '2026 (to wk 17)'];
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: [122, 47, 266, 2000, 1600][i] })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };

    // Uses default (real) text measurement. At 300px the band centers sit ~56px
    // apart; the year labels project to ~17px at -45° and the wide label to
    // ~54px, leaving "2025" and "2026 (to wk 17)" ~2px apart — a near miss.
    const area = { x: 60, y: 50, width: 300, height: 300 };
    const scales = computeScales(barSpec, area, barSpec.data);
    const axes = computeAxes(scales, area, fullStrategy, theme);
    expect(axes.x!.tickAngle).toBe(-45);
    const kept = axes.x!.ticks.map((t) => t.label);
    expect(kept).toContain('2025');
    expect(kept).toContain('2026 (to wk 17)');
    expect(kept.length).toBe(categories.length);
  });

  it('keeps all labels with a larger themed tick font at phone width (deployed blog regression)', () => {
    // Regression: the deployed blog theme sets axisTick: 14 (default 11). At
    // ~61px steps the larger font made the 1-D span overlap genuine, so 7.9.2
    // still dropped "2025" in production while the default theme passed every
    // test. Ribbon separation at -45° is 61·sin45 ≈ 43px vs the ~21px one line
    // at 14px needs — the labels never touch, so all five must survive.
    const categories = ['2022', '2023', '2024', '2025', '2026 (to wk 17)'];
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: [122, 47, 266, 2026, 1602][i] })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };
    const blogTheme = resolveTheme({ fonts: { sizes: { axisTick: 14 } } });

    const area = { x: 60, y: 50, width: 330, height: 300 };
    const scales = computeScales(barSpec, area, barSpec.data);
    const axes = computeAxes(scales, area, fullStrategy, blogTheme);
    expect(axes.x!.tickAngle).toBe(-45);
    expect(axes.x!.ticks.map((t) => t.label)).toEqual(categories);
  });

  it('keeps every label when one is very long — rotated labels are parallel ribbons', () => {
    // A very long final category does NOT force neighbors to drop. Rotated
    // labels all lean at the same angle from their own anchors, so adjacent
    // labels are parallel ribbons separated by step·sin(angle) — label LENGTH
    // is irrelevant to collision. The old 1-D horizontal-span model reported
    // phantom overlaps here and dropped "B", "C", and "D".
    const categories = ['A', 'B', 'C', 'D', 'This Is A Very Long Final Category Name'];
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: (i + 1) * 10 })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };
    const measure = (text: string) => ({ width: text.length * 8, height: 12 });
    const narrowArea = { x: 50, y: 50, width: 260, height: 300 };
    const scales = computeScales(barSpec, narrowArea, barSpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme, measure);
    expect(axes.x!.tickAngle).toBe(-45);

    // Every category keeps a tick — the diagonals never touch, so no label is
    // DROPPED. (The long one is ellipsized to fit the capped rotated-label
    // band, which is a separate concern from decimation; its full text is
    // preserved on `fullLabel`.)
    expect(axes.x!.ticks).toHaveLength(categories.length);
    const kept = axes.x!.ticks.map((t) => t.fullLabel ?? t.label);
    expect(kept).toEqual(categories);
  });

  it('truncates rotated labels that would overflow the capped reservation', () => {
    // Regression: the layout clamps the reserved rotated-label band to
    // X_AXIS_ROTATED_EXTENT_CAP (120px) but nothing shortened the drawn string,
    // so a long label rendered straight past the axis and through the source
    // line. Long labels must now be ellipsized to fit that band, with the full
    // text retained on `fullLabel` for tooltips and the a11y table.
    const categories = ['Short', 'An Extremely Long Category Label That Cannot Possibly Fit'];
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: (i + 1) * 10 })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };
    const measure = (text: string) => ({ width: text.length * 8, height: 12 });
    const area = { x: 50, y: 50, width: 260, height: 300 };
    const scales = computeScales(barSpec, area, barSpec.data);
    const axes = computeAxes(scales, area, fullStrategy, theme, measure);

    const ticks = axes.x!.ticks;
    const angle = axes.x!.tickAngle!;
    expect(Math.abs(angle)).toBeGreaterThan(10);

    // The short label is untouched and carries no fullLabel.
    const short = ticks.find((t) => t.value === 'Short')!;
    expect(short.label).toBe('Short');
    expect(short.fullLabel).toBeUndefined();

    // The long one is ellipsized, but its full text survives on fullLabel.
    const long = ticks.find((t) => t.value === categories[1])!;
    expect(long.label).not.toBe(categories[1]);
    expect(long.label.endsWith('…')).toBe(true);
    expect(long.fullLabel).toBe(categories[1]);

    // And the drawn label now fits the budget the reservation is computed from,
    // so it cannot overflow the band.
    const budget = maxRotatedLabelWidth(angle, theme.fonts.sizes.axisTick);
    expect(measure(long.label).width).toBeLessThanOrEqual(budget);
  });

  it('measures collision at the drawn tick spacing when an explicit tickCount thins upstream', () => {
    // 40 categories with tickCount: 8 — categoricalTicks retains every 5th
    // category, so the drawn ticks sit 5 band steps apart. The angle and
    // stride must use that real spacing: at ~45px apart the 8 labels fit at
    // -45° with no thinning. Keying on the raw ~9px band step would wrongly
    // escalate to -90° and stride away half the requested labels.
    const categories = Array.from({ length: 40 }, (_, i) => `Cat ${i + 1}`);
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: (i + 1) * 10 })),
      encoding: {
        x: { field: 'cat', type: 'nominal', axis: { tickCount: 8 } },
        y: { field: 'val', type: 'quantitative' },
      },
    };
    const measure = (text: string) => ({ width: text.length * 6, height: 12 });
    const area = { x: 50, y: 50, width: 360, height: 300 };
    const scales = computeScales(barSpec, area, barSpec.data);
    const axes = computeAxes(scales, area, fullStrategy, theme, measure);

    expect(axes.x!.tickAngle).toBe(-45);
    expect(axes.x!.ticks.length).toBe(8);
  });

  it('applies the last-anchored stride when even vertical labels cannot fit', () => {
    // 40 short categories on a 360px chart: ~9px steps fit nothing at any
    // angle (a vertical label ribbon needs ~17px), so the safety net keeps
    // every 3rd label counting back from the LAST category.
    const categories = Array.from({ length: 40 }, (_, i) => `C${i + 1}`);
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: categories.map((cat, i) => ({ cat, val: (i + 1) * 10 })),
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };
    const measure = (text: string) => ({ width: text.length * 6, height: 12 });
    const area = { x: 50, y: 50, width: 360, height: 300 };
    const scales = computeScales(barSpec, area, barSpec.data);
    const axes = computeAxes(scales, area, fullStrategy, theme, measure);

    expect(axes.x!.tickAngle).toBe(-90);
    const kept = axes.x!.ticks.map((t) => t.label);
    expect(kept).toEqual(Array.from({ length: 14 }, (_, i) => `C${1 + i * 3}`));
    // The stride anchors at the final category — the most recent one is
    // always labeled.
    expect(kept[kept.length - 1]).toBe('C40');
  });

  it('y-axis gridlines match ticks so every gridline has a label', () => {
    // Force thinning by using a measureText that reports wide labels
    const wideMeasure = () => ({ width: 200, height: 12 });
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, wideMeasure);

    // Y-axis gridlines should always match ticks 1:1 (every gridline gets a label)
    expect(axes.y!.gridlines.length).toBe(axes.y!.ticks.length);
    for (let i = 0; i < axes.y!.ticks.length; i++) {
      expect(axes.y!.gridlines[i].position).toBe(axes.y!.ticks[i].position);
    }
  });

  it('x-axis gridlines survive tick thinning when grid is enabled', () => {
    const specWithGrid: NormalizedChartSpec = {
      ...lineSpec,
      encoding: {
        x: { field: 'date', type: 'temporal', axis: { grid: true } },
        y: { field: 'value', type: 'quantitative' },
      },
    };

    const wideMeasure = () => ({ width: 200, height: 12 });
    const scales = computeScales(specWithGrid, chartArea, specWithGrid.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, wideMeasure);

    expect(axes.x!.gridlines.length).toBeGreaterThanOrEqual(axes.x!.ticks.length);
  });

  it('passes measureText to auto-rotation detection', () => {
    const barSpec: NormalizedChartSpec = {
      ...lineSpec,
      markType: 'bar',
      markDef: { type: 'bar', orient: 'vertical' },
      data: [
        { cat: 'A', val: 10 },
        { cat: 'B', val: 20 },
      ],
      encoding: {
        x: { field: 'cat', type: 'nominal' },
        y: { field: 'val', type: 'quantitative' },
      },
    };

    // measureText that reports very wide labels should trigger rotation
    const wideMeasure = () => ({ width: 1000, height: 12 });
    const scales = computeScales(barSpec, chartArea, barSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, wideMeasure);

    expect(axes.x!.tickAngle).toBe(-45);
  });
});

// ---------------------------------------------------------------------------
// Y-axis produces ~5 ticks at standard sizes
// ---------------------------------------------------------------------------

describe('y-axis tick density', () => {
  it('produces 5+ y-axis ticks at standard chart size with full density', () => {
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    // A 500x300 chart with domain [100, 500] should show ~5+ ticks, not just 2
    expect(axes.y!.ticks.length).toBeGreaterThanOrEqual(5);
  });

  it('y-axis thinning uses vertical overlap, not horizontal text width', () => {
    // Even with a measureText that reports very wide labels, y-axis should
    // not thin aggressively because overlap is checked vertically
    const wideMeasure = () => ({ width: 500, height: 12 });
    const scales = computeScales(lineSpec, chartArea, lineSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme, wideMeasure);

    // Wide label text shouldn't cause y-axis thinning (only height matters)
    expect(axes.y!.ticks.length).toBeGreaterThanOrEqual(5);
  });

  it('does not collapse to min/max when nice() domain creates a close last tick', () => {
    // Regression: domain [0, 340] nice()'s to [0, 350]. The old thinning path
    // kept both 340 and the endpoint 350, causing cascaded thinning down to
    // [0, 340] (2 ticks). Fix re-requests at lower counts from D3 instead.
    const barSpec: NormalizedChartSpec = {
      markType: 'bar',
      markDef: { type: 'bar' },
      data: [
        { year: '2019', v: 110 },
        { year: '2023', v: 340 },
      ],
      encoding: {
        x: { field: 'year', type: 'nominal' },
        y: { field: 'v', type: 'quantitative' },
      },
      chrome: {},
      annotations: [],
      responsive: true,
      theme: {},
      darkMode: 'off',
      labels: { density: 'auto', format: '' },
    };
    const scales = computeScales(barSpec, chartArea, barSpec.data);
    const axes = computeAxes(scales, chartArea, fullStrategy, theme);

    // The specific bug produced exactly [0, 340] — only the min and max with
    // no interior gridlines. Any output with interior values is a pass, even
    // if the count varies with D3's step choice across platforms.
    const values = axes.y!.ticks.map((t) => t.value);
    expect(values).not.toEqual([0, 340]);
    expect(values).not.toEqual([0, 350]);
    expect(axes.y!.ticks.length).toBeGreaterThanOrEqual(4);
  });

  it('adapts y-axis tick count down for short charts', () => {
    const shortArea = { x: 50, y: 50, width: 500, height: 140 };
    const scales = computeScales(lineSpec, shortArea, lineSpec.data);
    const axes = computeAxes(scales, shortArea, fullStrategy, theme);

    // Short charts should still show multiple ticks but fewer than tall ones
    expect(axes.y!.ticks.length).toBeGreaterThanOrEqual(2);
    expect(axes.y!.ticks.length).toBeLessThan(10);
  });

  it('steps continuous x-axis down when D3 overshoots on narrow temporal scales', () => {
    // D3 time scales jump between calendar units — a request for 6 ticks on
    // a 3-year range can return 4 (yearly) or 14 (quarterly). On a narrow
    // chart we want the sparser choice, not the dense one.
    const narrowTimeSpec: NormalizedChartSpec = {
      ...lineSpec,
      data: [
        { date: '2022-01-01', value: 10 },
        { date: '2022-12-01', value: 40 },
      ],
    };
    const narrowArea = { x: 50, y: 50, width: 300, height: 300 };
    const scales = computeScales(narrowTimeSpec, narrowArea, narrowTimeSpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme);

    // A 300px-wide time axis should show at most ~6 labels, not the 10-14
    // that D3 produces when its nice() step hops into monthly territory.
    expect(axes.x!.ticks.length).toBeLessThanOrEqual(6);
    expect(axes.x!.ticks.length).toBeGreaterThanOrEqual(2);
  });
});

describe('quantitative axis minimum tick floor', () => {
  // A tight domain like [73, 88] makes D3's `scale.ticks(2)` collapse to a
  // single nice value ([80]). Before the floor, this rendered as a lone tick
  // (a real iPhone blog chart showed only "80"). The floor must hold even at
  // very narrow widths where the target count drops to 2.
  const tightDomainSpec: NormalizedChartSpec = {
    markType: 'bar',
    markDef: { type: 'bar', orient: 'horizontal' },
    data: [
      { district: 'A', score: 79 },
      { district: 'B', score: 73 },
      { district: 'C', score: 88 },
    ],
    encoding: {
      y: { field: 'district', type: 'nominal' },
      x: {
        field: 'score',
        type: 'quantitative',
        axis: { format: '.0f', grid: true },
        scale: { domain: [73, 88], nice: false },
      },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    darkMode: 'off',
    labels: { density: 'all', format: '.0f' },
  };

  it('renders >= 2 ticks at a very narrow (320px-ish) chart width', () => {
    // Narrow chart area forces the minimal density target count down to 2,
    // where D3 collapses [73, 88] to the single tick "80" without the floor.
    const narrowArea = { x: 90, y: 50, width: 90, height: 180 };
    const scales = computeScales(tightDomainSpec, narrowArea, tightDomainSpec.data);
    const axes = computeAxes(scales, narrowArea, minimalStrategy, theme, undefined, {
      data: tightDomainSpec.data,
      encoding: tightDomainSpec.encoding as Encoding,
      markType: 'bar',
    });

    expect(axes.x).toBeDefined();
    expect(axes.x!.ticks.length).toBeGreaterThanOrEqual(2);
  });

  it('holds the 2-tick floor across a sweep of narrow widths', () => {
    for (const width of [60, 90, 120, 220, 320]) {
      const area = { x: 90, y: 50, width, height: 180 };
      const scales = computeScales(tightDomainSpec, area, tightDomainSpec.data);
      const axes = computeAxes(scales, area, minimalStrategy, theme, undefined, {
        data: tightDomainSpec.data,
        encoding: tightDomainSpec.encoding as Encoding,
        markType: 'bar',
      });
      expect(
        axes.x!.ticks.length,
        `expected >= 2 ticks at width ${width}, got ${axes.x!.ticks.length}`,
      ).toBeGreaterThanOrEqual(2);
    }
  });
});
