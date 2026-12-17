/**
 * SVG renderer guides: axes and tick labels, gridlines, legend entries, and
 * left y-axis title clearance across title font sizes.
 */

import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { AXIS_TITLE_GAP } from '@opendata-ai/openchart-core/internal';
import type { ChartSpec } from '@opendata-ai/openchart-engine';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec, lineSpec, pieSpec, singleSeriesLineSpec } from '../__test-fixtures__/specs';
import { renderChartSVG } from '../svg-renderer';
import { renderSpec } from './svg-renderer.test-support';

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Axes and tick labels
// ---------------------------------------------------------------------------

describe('axis rendering', () => {
  it('renders x-axis and y-axis groups', () => {
    const { svg } = renderSpec(lineSpec);
    const xAxis = svg.querySelector('.oc-axis-x');
    const yAxis = svg.querySelector('.oc-axis-y');
    expect(xAxis).not.toBeNull();
    expect(yAxis).not.toBeNull();
  });

  it('x-axis has tick labels as text elements', () => {
    const { svg } = renderSpec(lineSpec);
    const xAxis = svg.querySelector('.oc-axis-x');
    const labels = xAxis!.querySelectorAll('text');
    expect(labels.length).toBeGreaterThan(0);
    // Each label should have text content
    for (const label of labels) {
      expect(label.textContent!.length).toBeGreaterThan(0);
    }
  });

  it('y-axis has tick labels as text elements', () => {
    const { svg } = renderSpec(barSpec);
    const yAxis = svg.querySelector('.oc-axis-y');
    const labels = [...yAxis!.querySelectorAll('text')].map((t) => [
      t.getAttribute('class'),
      t.textContent,
    ]);
    expect(labels).toEqual([
      ['oc-axis-tick', 'A'],
      ['oc-axis-tick', 'B'],
      ['oc-axis-tick', 'C'],
    ]);
  });

  it('x-axis has a baseline line element for grounded marks', () => {
    const { svg, layout } = renderSpec(barSpec);
    const xAxis = svg.querySelector('.oc-axis-x');
    // One baseline along the bottom of the plot area, from its left to its right edge.
    const { x, y, width, height } = layout.area;
    const lines = [...xAxis!.querySelectorAll('line')].map((l) => [
      l.getAttribute('class'),
      ...['x1', 'y1', 'x2', 'y2'].map((a) => Number(l.getAttribute(a))),
    ]);
    expect(lines).toEqual([['oc-axis-line', x, y + height, x + width, y + height]]);
  });

  it('x-axis hides baseline for non-grounded marks', () => {
    const { svg } = renderSpec(lineSpec);
    const xAxis = svg.querySelector('.oc-axis-x');
    // The axis itself renders (its tick labels), only the baseline is left out.
    expect(xAxis!.querySelectorAll('text.oc-axis-tick')).toHaveLength(2);
    expect(xAxis!.querySelectorAll('line')).toHaveLength(0);
  });

  it('x-tick labels hang below the axis line by the label padding (no hugging)', () => {
    const { svg, layout } = renderSpec(barSpec);
    const xAxis = svg.querySelector('.oc-axis-x')!;
    const axisLineY = Number(xAxis.querySelector('line')!.getAttribute('y2'));
    const labels = Array.from(xAxis.querySelectorAll('text.oc-axis-tick'));
    expect(labels.length).toBeGreaterThan(0);

    const pad = layout.theme.spacing.xAxisLabelPadding;
    const fontSize = layout.axes.x.tickLabelStyle.fontSize;
    for (const label of labels) {
      // No dominant-baseline: the renderer positions the alphabetic baseline
      // directly (WebKit mishandles hanging). The label TOP still sits a full
      // padding gap below the axis line; the baseline is that top + ascent.
      expect(label.getAttribute('dominant-baseline')).toBeNull();
      expect(Number(label.getAttribute('y'))).toBeCloseTo(axisLineY + pad + fontSize * 0.8, 1);
    }
  });
});

// ---------------------------------------------------------------------------
// Gridlines
// ---------------------------------------------------------------------------

describe('gridline rendering', () => {
  it('renders gridlines as line elements within axis groups', () => {
    const { svg, layout } = renderSpec(lineSpec);
    // One horizontal gridline per layout gridline, at its position, keyed by tick value.
    const yAxis = svg.querySelector('.oc-axis-y');
    const gridlines = [...yAxis!.querySelectorAll('line')].map((l) => [
      l.getAttribute('class'),
      Number(l.getAttribute('y1')),
      Number(l.getAttribute('y2')),
      l.getAttribute('data-tick-key'),
    ]);
    const keys = ['10', '15', '20', '25', '30', '35', '40'];
    expect(gridlines).toEqual(
      layout.axes.y!.gridlines.map((g, i) => ['oc-gridline', g.position, g.position, keys[i]]),
    );
  });

  it('gridlines have stroke-opacity for subtlety', () => {
    const { svg } = renderSpec(lineSpec);
    const yAxis = svg.querySelector('.oc-axis-y');
    const gridlines = yAxis!.querySelectorAll('line');
    for (const gl of gridlines) {
      const opacity = gl.getAttribute('stroke-opacity');
      if (opacity) {
        // Gridlines should be subtle (less than 1.0 opacity)
        expect(Number(opacity)).toBeLessThan(1);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Legend
// ---------------------------------------------------------------------------

describe('legend rendering', () => {
  /** Legend is auto-suppressed for line charts with endpoint labels; force it on for these tests. */
  const lineSpecWithLegend = { ...lineSpec, legend: { show: true } };

  it('multi-series chart renders legend entries', () => {
    const { svg } = renderSpec(lineSpecWithLegend);
    const legend = svg.querySelector('.oc-legend');
    expect(legend).not.toBeNull();
    const entries = legend!.querySelectorAll('.oc-legend-entry');
    // lineSpec has US and UK series
    expect(entries.length).toBe(2);
  });

  it('legend entries have labels with series names', () => {
    const { svg } = renderSpec(lineSpecWithLegend);
    const entries = svg.querySelectorAll('.oc-legend-entry');
    const labels: string[] = [];
    for (const entry of entries) {
      const text = entry.querySelector('text');
      if (text?.textContent) labels.push(text.textContent);
    }
    expect(labels).toContain('US');
    expect(labels).toContain('UK');
  });

  it('legend entries have data-legend-label attribute', () => {
    const { svg } = renderSpec(lineSpecWithLegend);
    const entries = svg.querySelectorAll('.oc-legend-entry');
    expect([...entries].map((entry) => entry.getAttribute('data-legend-label'))).toEqual([
      'US',
      'UK',
    ]);
  });

  it('legend entries are toggle buttons with a 24px hit target', () => {
    const { svg } = renderSpec(lineSpecWithLegend);
    const legend = svg.querySelector('.oc-legend');
    expect(legend!.getAttribute('role')).toBe('group');
    expect(legend!.getAttribute('aria-label')).toBe('Chart legend');
    const entries = legend!.querySelectorAll('.oc-legend-entry');
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.getAttribute('role')).toBe('button');
      expect(entry.getAttribute('tabindex')).toBe('0');
      expect(entry.getAttribute('aria-pressed')).toBe('true');
      expect(entry.getAttribute('data-legend-active')).toBe('true');
      const hit = entry.querySelector('.oc-legend-hit');
      expect(hit).not.toBeNull();
      expect(Number(hit!.getAttribute('height'))).toBeGreaterThanOrEqual(24);
    }
  });

  it('single-series chart has no legend entries', () => {
    const { svg } = renderSpec(singleSeriesLineSpec);
    const entries = svg.querySelectorAll('.oc-legend-entry');
    expect(entries.length).toBe(0);
  });

  it('pie chart omits the legend when slice labels name each slice', () => {
    // Leader-line labels already identify every slice, so a legend would just
    // restate them. See the arc redundancy rule in engine legend/compute.ts.
    const { svg } = renderSpec(pieSpec);
    const entries = svg.querySelectorAll('.oc-legend-entry');
    expect(entries.length).toBe(0);
  });

  it('pie chart renders legend entries when slice labels are off', () => {
    // No slice labels means the legend is the only thing naming the slices.
    const { svg } = renderSpec({ ...pieSpec, labels: { density: 'none' } } as ChartSpec);
    const entries = svg.querySelectorAll('.oc-legend-entry');
    expect(entries.length).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Y-axis title spacing (regression for the title overlapping the tick labels)
// ---------------------------------------------------------------------------

describe('left y-axis title spacing', () => {
  // Builds a chart with a left y-axis title and reads back the real geometry to
  // compute the horizontal clearance between the widest tick label's far (left)
  // edge and the rotated title's near (right) edge. A non-negative clearance
  // means they don't overlap; the bug was a negative one at large font sizes.
  const yTitleSpec = (axisTitleSize: number, values: number[]): ChartSpec => ({
    mark: { type: 'line' },
    data: values.map((v, i) => ({ year: String(2018 + i), pct: v })),
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: {
        field: 'pct',
        type: 'quantitative',
        // Force gutter ticks: this suite measures title-vs-gutter-label
        // clearance, which only exists when tick labels sit in a left gutter.
        // Line charts default to inline ticks (rendered inside the plot), where
        // there is no gutter label to clear — that case is guarded separately by
        // the "inline y-axis title inside the container" test in the engine.
        axis: { title: 'Spring 2026 pass rate', format: '.0f%', tickPosition: 'gutter' },
      },
    },
    chrome: { title: 'Pass rate' },
    // The deck renders axis titles via theme.fonts.sizes.body; vary it to
    // reproduce the large-font overlap.
    theme: { fonts: { sizes: { body: axisTitleSize } } },
  });

  // Clearance = (widest tick label's left edge) - (title glyph's right edge).
  // Tick labels: end-anchored at their rendered x, so left edge = x - width.
  // Title: text-anchor=middle, rotated, center at the title's x attr; its glyph
  // box extends fontSize/2 toward the labels (the +x direction).
  const measureClearance = (axisTitleSize: number, values: number[]): number => {
    const container = createContainer(700, 450);
    const layout = compileChart(yTitleSpec(axisTitleSize, values), {
      width: 700,
      height: 450,
    });
    const svg = renderChartSVG(layout, container);

    const title = svg.querySelector('.oc-axis-title') as SVGTextElement | null;
    expect(title).not.toBeNull();
    const titleCenterX = Number(title!.getAttribute('x'));
    const titleNearEdge = titleCenterX + axisTitleSize / 2;

    const tickStyle = layout.axes.y!.tickLabelStyle;
    const labels = [...svg.querySelectorAll('.oc-axis-y .oc-axis-tick')];
    expect(labels.length).toBe(layout.axes.y!.ticks.length);
    let widestLeftEdge = Number.POSITIVE_INFINITY;
    for (const label of labels) {
      expect(label.getAttribute('text-anchor')).toBe('end');
      const w = estimateTextWidth(
        label.textContent ?? '',
        tickStyle.fontSize,
        tickStyle.fontWeight ?? 400,
      );
      widestLeftEdge = Math.min(widestLeftEdge, Number(label.getAttribute('x')) - w);
    }

    return widestLeftEdge - titleNearEdge;
  };

  const PASS_RATES = [38, 41, 46, 52, 49, 61]; // labels like "38%" ... "61%"
  // Require real breathing room, not just non-overlap. At the deck font size the
  // old code left only ~3.5px (glyphs visibly touching), which this floor rejects.
  const MIN_CLEARANCE = AXIS_TITLE_GAP - 1;

  it('keeps the title clear of the tick labels at the default font size', () => {
    expect(measureClearance(13, PASS_RATES)).toBeGreaterThanOrEqual(MIN_CLEARANCE);
  });

  it('keeps the title clear of the tick labels at a large (deck) font size', () => {
    // The slide deck uses body=21 for axis titles. Under the old fixed gap this
    // left only ~3.5px and the title glyphs touched the labels (the reported bug).
    expect(measureClearance(21, PASS_RATES)).toBeGreaterThanOrEqual(MIN_CLEARANCE);
  });

  it('does not lose clearance as the title font size grows', () => {
    // The original bug: clearance shrank ~1px per font-size point as the title's
    // half-glyph ate the fixed gap, so big titles overlapped (negative clearance
    // at body=36). Now the half-glyph is folded into the offset, so clearance
    // holds at ~AXIS_TITLE_GAP across the whole font range instead of collapsing.
    const sizes = [13, 18, 21, 28, 36];
    for (const s of sizes) {
      expect(measureClearance(s, PASS_RATES)).toBeGreaterThanOrEqual(MIN_CLEARANCE);
    }
  });
});
