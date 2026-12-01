import type { ChartLayout, ChartSpec, LayoutStrategy, Rect } from '@opendata-ai/openchart-core';
import { computeLabelBounds, estimateTextWidth, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { computePieMarks } from '../compute';
import { computePieLabels } from '../labels';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

const chartArea: Rect = { x: 50, y: 20, width: 400, height: 400 };

const fullStrategy: LayoutStrategy = {
  labelMode: 'all',
  legendPosition: 'right',
  annotationPosition: 'inline',
  axisLabelDensity: 'full',
};

function expectUnlabelledFallback(
  input: ChartSpec,
  layout: ChartLayout,
  width: number,
  height: number,
) {
  const unlabelled = compileChart({ ...input, labels: false }, { width, height, onWarn: () => {} });
  expect(layout.marks).toEqual(unlabelled.marks);
  expect(layout.legend).toEqual(unlabelled.legend);
}

function makeBasicPieSpec(): NormalizedChartSpec {
  return {
    markType: 'arc',
    markDef: { type: 'arc' },
    data: [
      { category: 'A', value: 40 },
      { category: 'B', value: 30 },
      { category: 'C', value: 20 },
      { category: 'D', value: 10 },
    ],
    encoding: {
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'category', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    darkMode: 'off',
    labels: { density: 'auto', format: '' },
  };
}

function makeSmallSlicePieSpec(): NormalizedChartSpec {
  return {
    markType: 'arc',
    markDef: { type: 'arc' },
    data: [
      { category: 'Big', value: 90 },
      { category: 'Medium', value: 7 },
      { category: 'Tiny1', value: 1 },
      { category: 'Tiny2', value: 1 },
      { category: 'Tiny3', value: 1 },
    ],
    encoding: {
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'category', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    darkMode: 'off',
    labels: { density: 'auto', format: '' },
  };
}

function makeDonutSpec(): NormalizedChartSpec {
  return {
    markType: 'arc',
    markDef: { type: 'arc', innerRadius: 0.5 },
    data: [
      { segment: 'Desktop', users: 55 },
      { segment: 'Mobile', users: 35 },
      { segment: 'Tablet', users: 10 },
    ],
    encoding: {
      y: { field: 'users', type: 'quantitative' },
      color: { field: 'segment', type: 'nominal' },
    },
    chrome: {},
    annotations: [],
    responsive: true,
    theme: {},
    darkMode: 'off',
    labels: { density: 'auto', format: '' },
  };
}

// ---------------------------------------------------------------------------
// computePieMarks tests
// ---------------------------------------------------------------------------

describe('computePieMarks', () => {
  describe('basic pie', () => {
    it('produces ArcMarks for each category', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      expect(marks).toHaveLength(4);
      expect(marks.every((m) => m.type === 'arc')).toBe(true);
    });

    it('arc paths are non-empty strings', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      for (const mark of marks) {
        expect(mark.path).toMatch(/^M[-\d.]/);
      }
    });

    it('arcs are sorted largest first', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      // First arc should be largest (A: 40)
      const firstArc = marks[0];
      expect(firstArc.aria.label).toContain('A');

      // Arc angles should be in descending order (largest angle first)
      const angles = marks.map((m) => m.endAngle - m.startAngle);
      for (let i = 0; i < angles.length - 1; i++) {
        expect(angles[i]).toBeGreaterThanOrEqual(angles[i + 1] - 0.02); // pad angle tolerance
      }
    });

    it('pie has zero inner radius', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      for (const mark of marks) {
        expect(mark.innerRadius).toBe(0);
      }
    });

    it('arcs are separated by a 1.5px stroke in the canvas color', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      // No theme in hand: the separator falls back to white.
      for (const mark of marks) {
        expect(mark.stroke).toBe('#ffffff');
        expect(mark.strokeWidth).toBe(1.5);
      }

      const darkMarks = computePieMarks(
        spec,
        scales,
        chartArea,
        fullStrategy,
        0,
        resolveTheme({ colors: { background: '#0b0f14' } }),
      );
      for (const mark of darkMarks) {
        expect(mark.stroke).toBe('#0b0f14');
      }
    });

    it('each arc has aria label with value and percentage', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      expect(marks[0].aria.label).toContain('40');
      expect(marks[0].aria.label).toContain('%');
    });

    it('each arc has a centroid point for label positioning', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      for (const mark of marks) {
        // The centroid sits inside the slice: within outerRadius of the pie center.
        const dist = Math.hypot(mark.centroid.x - mark.center.x, mark.centroid.y - mark.center.y);
        expect(dist).toBeGreaterThan(0);
        expect(dist).toBeLessThan(mark.outerRadius);
      }
    });
  });

  describe('small-slice grouping', () => {
    it('groups slices below threshold into "Other"', () => {
      const spec = makeSmallSlicePieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      // Tiny1, Tiny2, Tiny3 are each 1% (< 3% threshold) -> grouped into "Other"
      const labels = marks.map((m) => m.aria.label);
      const otherSlice = labels.find((l) => l.includes('Other'));
      expect(otherSlice).toBeTruthy();

      // Should be 3 marks: Big, Medium, Other
      expect(marks).toHaveLength(3);
    });
  });

  describe('donut variant', () => {
    it('donut has positive inner radius', () => {
      const spec = makeDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      for (const mark of marks) {
        expect(mark.innerRadius).toBeGreaterThan(0);
      }
    });

    it('donut inner radius is about 60% of outer radius', () => {
      const spec = makeDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      const ratio = marks[0].innerRadius / marks[0].outerRadius;
      expect(ratio).toBeCloseTo(0.6, 1);
    });
  });

  describe('angle range (startAngle/endAngle)', () => {
    function makeHalfDonutSpec(): NormalizedChartSpec {
      return {
        markType: 'arc',
        markDef: {
          type: 'arc',
          innerRadius: 0.5,
          startAngle: -Math.PI / 2,
          endAngle: Math.PI / 2,
        },
        data: [
          { party: 'Dem', seats: 213 },
          { party: 'GOP', seats: 222 },
        ],
        encoding: {
          y: { field: 'seats', type: 'quantitative' },
          color: { field: 'party', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
    }

    it('defaults to a full circle when startAngle/endAngle are unset', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      const totalSweep = marks.reduce((sum, m) => sum + (m.endAngle - m.startAngle), 0);
      expect(totalSweep).toBeCloseTo(Math.PI * 2, 1);
    });

    it('restricts the total sweep to the requested half-donut range', () => {
      const spec = makeHalfDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      const minStart = Math.min(...marks.map((m) => m.startAngle));
      const maxEnd = Math.max(...marks.map((m) => m.endAngle));
      expect(minStart).toBeCloseTo(-Math.PI / 2, 1);
      expect(maxEnd).toBeCloseTo(Math.PI / 2, 1);
    });

    it('half-donut slices still sum proportionally to their seat share', () => {
      const spec = makeHalfDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      const gopMark = marks.find((m) => m.aria.label.includes('GOP'));
      const demMark = marks.find((m) => m.aria.label.includes('Dem'));
      expect(gopMark).toBeDefined();
      expect(demMark).toBeDefined();
      // 222 seats > 213 seats, so GOP's sweep should be larger.
      const gopSweep = gopMark!.endAngle - gopMark!.startAngle;
      const demSweep = demMark!.endAngle - demMark!.startAngle;
      expect(gopSweep).toBeGreaterThan(demSweep);
    });

    it('half-donut arcs fit within the chart area (non-empty paths, positive radii)', () => {
      const spec = makeHalfDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      for (const mark of marks) {
        expect(mark.path).toMatch(/^M[-\d.]/);
        expect(mark.outerRadius).toBeGreaterThan(0);
        expect(mark.innerRadius).toBeGreaterThan(0);
      }
    });

    it('half-donut swept geometry stays within the chart area bounds', () => {
      const spec = makeHalfDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      const left = chartArea.x;
      const right = chartArea.x + chartArea.width;
      const top = chartArea.y;
      const bottom = chartArea.y + chartArea.height;

      // The -PI/2..PI/2 sweep spans the TOP half-disc: its bounding box is
      // x in [-R, R], y in [-R, 0] relative to center (up is -y here). So the
      // swept extremes are center.x ± R horizontally and [center.y - R,
      // center.y] vertically. All must land inside the chart area.
      for (const mark of marks) {
        const r = mark.outerRadius;
        expect(mark.center.x - r).toBeGreaterThanOrEqual(left - 0.5);
        expect(mark.center.x + r).toBeLessThanOrEqual(right + 0.5);
        expect(mark.center.y - r).toBeGreaterThanOrEqual(top - 0.5);
        expect(mark.center.y).toBeLessThanOrEqual(bottom + 0.5);
        // Centroids (label anchors) must also fall inside the area.
        expect(mark.centroid.x).toBeGreaterThanOrEqual(left);
        expect(mark.centroid.x).toBeLessThanOrEqual(right);
        expect(mark.centroid.y).toBeGreaterThanOrEqual(top);
        expect(mark.centroid.y).toBeLessThanOrEqual(bottom);
      }
    });
  });

  describe('edge cases', () => {
    it('returns empty array when no value encoding', () => {
      const spec: NormalizedChartSpec = {
        markType: 'arc',
        markDef: { type: 'arc' },
        data: [{ category: 'A' }],
        encoding: {
          color: { field: 'category', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);
      expect(marks).toHaveLength(0);
    });

    it('returns empty array for empty data', () => {
      const spec: NormalizedChartSpec = {
        markType: 'arc',
        markDef: { type: 'arc' },
        data: [],
        encoding: {
          y: { field: 'value', type: 'quantitative' },
          color: { field: 'category', type: 'nominal' },
        },
        chrome: {},
        annotations: [],
        responsive: true,
        theme: {},
        darkMode: 'off',
        labels: { density: 'auto', format: '' },
      };
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);
      expect(marks).toHaveLength(0);
    });
  });
});

// ---------------------------------------------------------------------------
// computePieLabels tests
// ---------------------------------------------------------------------------

describe('computePieLabels', () => {
  it('produces labels for each arc mark', () => {
    const spec = makeBasicPieSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);
    const labels = computePieLabels(marks, chartArea);

    expect(labels).toHaveLength(marks.length);
  });

  it('labels have connector lines to centroids', () => {
    const spec = makeBasicPieSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);
    const labels = computePieLabels(marks, chartArea);

    const visibleLabels = labels.filter((l) => l.visible);
    expect(visibleLabels.length).toBeGreaterThan(0);
    for (const label of visibleLabels) {
      // Runs from the label to its own slice's centroid.
      expect(label.connector!.from).toEqual({ x: label.x, y: label.y });
      expect(label.connector!.to).toEqual(marks[label.index!].centroid);
    }
  });
});

describe('authored arc radii and label space', () => {
  const source: ChartSpec = {
    mark: { type: 'arc', innerRadius: 0.6 },
    data: [
      { party: 'Labour', seats: 180 },
      { party: 'Conservative', seats: 140 },
      { party: 'Liberal', seats: 64 },
      { party: 'Other', seats: 21 },
    ],
    encoding: {
      theta: { field: 'seats', type: 'quantitative' },
      color: { field: 'party', type: 'nominal' },
    },
    legend: { show: false },
    labels: { density: 'all' },
  };

  it.each([0, 0.2, 0.6, 0.9, 1, 20, 500])('honors innerRadius %s at 600 by 400', (radius) => {
    const layout = compileChart(
      { ...source, mark: { type: 'arc', innerRadius: radius } },
      { width: 600, height: 400 },
    );
    const arcs = layout.marks.filter((mark) => mark.type === 'arc');
    expect(arcs).toHaveLength(4);
    for (const arc of arcs) {
      const expected =
        radius < 1
          ? radius * arc.outerRadius
          : Math.min(
              (radius * arc.outerRadius) /
                (Math.min(layout.area.width, layout.area.height) * 0.425),
              arc.outerRadius * 0.95,
            );
      expect(arc.innerRadius).toBeCloseTo(expected);
    }
  });

  it.each([12, 14])('fits half-sweep labels without wasting radius at axisTick %s', (axisTick) => {
    for (const width of [330, 360, 656, 680]) {
      const input: ChartSpec = {
        ...source,
        mark: { type: 'arc', innerRadius: 0.3, startAngle: -Math.PI / 2, endAngle: Math.PI / 2 },
        theme: { fonts: { sizes: { axisTick } } },
      };
      const layout = compileChart(input, { width, height: 446 });
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(4);
      for (const arc of arcs) {
        expect(arc.label?.visible).toBe(true);
        const bounds = computeLabelBounds(arc.label!);
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      }
      const unlabelled = compileChart({ ...input, labels: false }, { width, height: 446 });
      const plainArc = unlabelled.marks.find((mark) => mark.type === 'arc');
      if (!plainArc || plainArc.type !== 'arc') throw new Error('Expected an arc');
      expect(plainArc.outerRadius).toBeCloseTo(
        Math.min(unlabelled.area.width / 2, unlabelled.area.height) * 0.85,
      );
      const reserveForSide = (isRight: boolean) => {
        const texts = arcs
          .filter((arc) => Math.sin((arc.startAngle + arc.endAngle) / 2) > 0 === isRight)
          .map((arc) => arc.label!.text);
        return texts.length
          ? Math.max(...texts.map((text) => estimateTextWidth(text, 11))) + 20
          : 0;
      };
      const availableWidth =
        layout.area.width -
        Math.min(reserveForSide(false), layout.area.width * 0.25) -
        Math.min(reserveForSide(true), layout.area.width * 0.25);
      expect(arcs[0].outerRadius).toBeCloseTo(
        Math.min(availableWidth / 2, layout.area.height) * 0.85,
      );
      // The contract caps the reserve at one quarter of the available width.
      expect(arcs[0].outerRadius).toBeGreaterThanOrEqual(plainArc.outerRadius / 2);
      expect(arcs[0].outerRadius).toBeLessThan(plainArc.outerRadius);
    }
  });

  it('keeps height-limited full-sweep radii unchanged when labels are present', () => {
    const layout = compileChart(source, { width: 1280, height: 400 });
    const arc = layout.marks.find((mark) => mark.type === 'arc');
    if (!arc || arc.type !== 'arc') throw new Error('Expected an arc');
    expect(arc.outerRadius).toBeCloseTo(
      (Math.min(layout.area.width, layout.area.height) * 0.85) / 2,
    );
  });

  it.each([
    12, 14,
  ])('keeps an uneven height-limited desktop pie centered at axisTick %s', (axisTick) => {
    const layout = compileChart(
      {
        mark: 'arc',
        data: [
          { name: 'Short', value: 60 },
          { name: 'A much longer name', value: 40 },
        ],
        encoding: {
          theta: { field: 'value', type: 'quantitative' },
          color: { field: 'name', type: 'nominal' },
        },
        labels: { density: 'all' },
        legend: { show: false },
        theme: { fonts: { sizes: { axisTick } } },
      },
      { width: 1280, height: 400 },
    );
    const arcs = layout.marks.filter((mark) => mark.type === 'arc');
    expect(arcs).toHaveLength(2);
    for (const arc of arcs) {
      expect(arc.outerRadius).toBeCloseTo(layout.area.height * 0.425);
      expect(arc.center.x).toBe(layout.area.x + layout.area.width / 2);
    }
  });

  it.each([12, 14])('fits unaffixed browser-share pie labels at axisTick %s', (axisTick) => {
    const input: ChartSpec = {
      mark: 'arc',
      data: [
        { browser: 'Chrome', share: 63.6 },
        { browser: 'Safari', share: 19.8 },
        { browser: 'Edge', share: 5.3 },
        { browser: 'Others', share: 11.3 },
      ],
      encoding: {
        theta: { field: 'share', type: 'quantitative' },
        color: { field: 'browser', type: 'nominal' },
      },
      theme: { fonts: { sizes: { axisTick } } },
    };
    for (const width of [390, 330, 360, 680, 1280]) {
      const layout = compileChart(input, { width, height: 446 });
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(4);
      for (const arc of arcs) {
        expect(arc.label?.visible).toBe(true);
        const box = computeLabelBounds(arc.label!);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      const unlabelled = compileChart({ ...input, labels: false }, { width, height: 446 });
      const plain = unlabelled.marks.find((mark) => mark.type === 'arc');
      if (!plain || plain.type !== 'arc') throw new Error('Expected an arc');
      expect(plain.outerRadius).toBeCloseTo(
        Math.min(unlabelled.area.width, unlabelled.area.height) * 0.425,
      );
      const unreservedRadius = Math.min(layout.area.width, layout.area.height) * 0.425;
      if (width >= 680) expect(arcs[0].outerRadius).toBeCloseTo(unreservedRadius);
      else expect(arcs[0].outerRadius).toBeLessThan(unreservedRadius);
    }
  });

  it.each([
    12, 14,
  ])('fits affixed full-circle labels or restores unlabelled geometry at axisTick %s', (axisTick) => {
    const input: ChartSpec = {
      mark: { type: 'arc', innerRadius: 0.3 },
      data: [
        { group: 'North', value: 38 },
        { group: 'South', value: 27 },
        { group: 'East', value: 21 },
        { group: 'West', value: 14 },
      ],
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'group', type: 'nominal' },
      },
      labels: { prefix: '~', suffix: ' share' },
      theme: { fonts: { sizes: { axisTick } } },
    };
    for (const width of [330, 360, 390, 680]) {
      const layout = compileChart(input, { width, height: 400 });
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(4);
      if (width <= 360) {
        expectUnlabelledFallback(input, layout, width, 400);
        continue;
      }
      for (const arc of arcs) {
        expect(arc.label?.visible).toBe(true);
        const box = computeLabelBounds(arc.label!);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  });

  it.each([
    12, 14,
  ])('fits wide affixed full-circle labels or restores unlabelled geometry at axisTick %s', (axisTick) => {
    const input: ChartSpec = {
      ...source,
      labels: { density: 'all', prefix: '~', suffix: ' seats' },
      theme: { fonts: { sizes: { axisTick } } },
    };
    for (const width of [330, 360, 390, 680]) {
      const layout = compileChart(input, { width, height: 446 });
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(4);
      if (width < 680) {
        expectUnlabelledFallback(input, layout, width, 446);
        continue;
      }
      for (const arc of arcs) {
        expect(arc.label?.visible).toBe(true);
        const box = computeLabelBounds(arc.label!);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    }
  });

  it.each([12, 14])('reserves each side of a CO2 pie independently at axisTick %s', (axisTick) => {
    const input: ChartSpec = {
      mark: 'arc',
      data: [
        { country: 'China', emissions: 12600 },
        { country: 'United States', emissions: 4500 },
        { country: 'India', emissions: 3000 },
        { country: 'Russia', emissions: 1900 },
        { country: 'Japan', emissions: 1000 },
        { country: 'Germany', emissions: 620 },
        { country: 'South Korea', emissions: 590 },
        { country: 'Iran', emissions: 580 },
        { country: 'Canada', emissions: 530 },
        { country: 'Indonesia', emissions: 490 },
        { country: 'Saudi Arabia', emissions: 480 },
        { country: 'Turkey', emissions: 420 },
      ],
      encoding: {
        theta: { field: 'emissions', type: 'quantitative' },
        color: { field: 'country', type: 'nominal' },
      },
      labels: { density: 'all' },
      legend: { show: false },
      theme: { fonts: { sizes: { axisTick } } },
    };
    for (const width of [390, 330, 360, 680]) {
      const layout = compileChart(input, { width, height: 520, onWarn: () => {} });
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(6);
      if (width === 330) {
        expectUnlabelledFallback(input, layout, width, 520);
        continue;
      }
      for (const arc of arcs) {
        expect(arc.label?.visible).toBe(true);
        const box = computeLabelBounds(arc.label!);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      if (width === 390) {
        expect(arcs[0].outerRadius).toBeCloseTo(65.768325, 6);
        expect(arcs[0].outerRadius).toBeGreaterThan(49.9154);
        expect(arcs[0].center.x).toBeCloseTo(202.044325, 6);
      }
    }
  });

  it('preserves budget donut proportions on mobile and authored pixels on desktop', () => {
    const input: ChartSpec = {
      mark: { type: 'arc', innerRadius: 70 },
      data: [
        { category: 'Healthcare', spending: 24 },
        { category: 'Social Security', spending: 21 },
        { category: 'Defense', spending: 13 },
        { category: 'Net Interest', spending: 13 },
        { category: 'All Other', spending: 29 },
      ],
      encoding: {
        theta: { field: 'spending', type: 'quantitative' },
        color: { field: 'category', type: 'nominal' },
      },
    };
    const desktop = compileChart(input, { width: 1280, height: 480 });
    const desktopArc = desktop.marks.find((mark) => mark.type === 'arc');
    if (!desktopArc || desktopArc.type !== 'arc') throw new Error('Expected an arc');
    expect(desktopArc.innerRadius).toBe(70);
    for (const width of [390, 330, 360, 680, 1280]) {
      const layout = compileChart(input, { width, height: 480 });
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(5);
      const unreservedOuter = Math.min(layout.area.width, layout.area.height) * 0.425;
      for (const arc of arcs) {
        if (width === 1280) expect(arc.innerRadius).toBe(70);
        else
          expect(
            Math.abs(arc.innerRadius / arc.outerRadius - 70 / unreservedOuter),
          ).toBeLessThanOrEqual(0.001);
        if (width === 390) expect(arc.outerRadius - arc.innerRadius).toBeGreaterThanOrEqual(12);
      }
    }
  });

  it.each([
    0, 40,
  ])('falls back to an unlabelled arc with a legend at panel width, innerRadius %s', (innerRadius) => {
    const input: ChartSpec = {
      mark: { type: 'arc', innerRadius },
      data: [
        { source: 'Coal', share: 35.2 },
        { source: 'Natural Gas', share: 22.5 },
        { source: 'Hydro', share: 14.8 },
        { source: 'Nuclear', share: 9.2 },
        { source: 'Renewables', share: 15.6 },
        { source: 'Oil & Other', share: 2.7 },
      ],
      encoding: {
        theta: { field: 'share', type: 'quantitative' },
        color: { field: 'source', type: 'nominal' },
      },
      chrome: { subtitle: 'in 2023' },
    };
    const legends: ChartSpec['legend'][] = [undefined, { position: 'bottom' }];
    for (const legend of legends) {
      const layout = compileChart({ ...input, legend }, { width: 171, height: 400 });
      const unlabelled = compileChart(
        { ...input, legend, labels: false },
        { width: 171, height: 400 },
      );
      const arcs = layout.marks.filter((mark) => mark.type === 'arc');
      expect(arcs).toHaveLength(6);
      expect(arcs.every((arc) => arc.label === undefined)).toBe(true);
      for (const arc of arcs) {
        expect(arc.outerRadius).toBeCloseTo(
          Math.min(layout.area.width, layout.area.height) * 0.425,
        );
      }
      expect(layout.legend).toEqual(unlabelled.legend);
      expect(layout.legend?.entries.map((entry) => entry.label)).toEqual(
        legend
          ? ['Coal', 'Natural Gas', '+4 more']
          : ['Coal', 'Natural Gas', 'Hydro', 'Nuclear', '+2 more'],
      );
      expect(input.labels).toBeUndefined();
    }
  });
});

describe('donut center text fitting', () => {
  function centerText(innerRadius: number, text: string, subtitle?: string) {
    const layout = compileChart(
      {
        mark: { type: 'arc', innerRadius, centerLabel: { text, subtitle } },
        data: [
          { category: 'A', value: 60 },
          { category: 'B', value: 40 },
        ],
        encoding: {
          theta: { field: 'value', type: 'quantitative' },
          color: { field: 'category', type: 'nominal' },
        },
        labels: false,
        legend: { show: false },
      },
      {
        width: 1280,
        height: 400,
        measureText: (value, size) => ({ width: (value.length * size) / 2, height: size }),
      },
    );
    const arc = layout.marks.find((mark) => mark.type === 'arc');
    if (!arc || arc.type !== 'arc') throw new Error('Expected an arc');
    return {
      arc,
      marks: layout.marks.filter((mark) => mark.type === 'textMark'),
      theme: layout.theme,
    };
  }

  it('keeps fitting value and secondary marks unchanged', () => {
    const { arc, marks, theme } = centerText(70, '12345', 'stats');
    const captionSize = theme.fonts.sizes.small;
    const common = {
      type: 'textMark',
      x: arc.center.x,
      fontFamily: theme.fonts.family,
      textAnchor: 'middle',
      dominantBaseline: 'central',
      data: {},
      aria: { decorative: true },
    };
    expect(marks).toEqual([
      {
        ...common,
        key: 'oc-center-value',
        y: arc.center.y - captionSize * 0.6,
        text: '12345',
        fill: theme.colors.text,
        fontSize: 22,
        fontWeight: theme.fonts.weights.semibold,
      },
      {
        ...common,
        key: 'oc-center-subtitle',
        y: arc.center.y - captionSize * 0.6 + 22 * 0.75 + captionSize * 0.4,
        text: 'stats',
        fill: theme.colors.axis,
        fontSize: captionSize,
        fontWeight: theme.fonts.weights.normal,
      },
    ]);
  });

  it('shrinks the value to the measured inscribed width', () => {
    const { arc, marks } = centerText(25, '12345', 'stats');
    expect(marks).toHaveLength(2);
    expect(marks[0].fontSize).toBe(16);
    expect(marks[0].fontSize).toBeGreaterThanOrEqual(11);
    expect((5 * marks[0].fontSize) / 2).toBeLessThanOrEqual(2 * arc.innerRadius * 0.8);
  });

  it('drops a secondary line that does not fit and recenters the value', () => {
    const { arc, marks } = centerText(25, '41%', 'Long caption');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({
      key: 'oc-center-value',
      text: '41%',
      fontSize: 22,
      y: arc.center.y,
    });
  });

  it('omits the whole center label when the value cannot fit at 11px', () => {
    const { marks } = centerText(10, 'Revenue', 'stats');
    expect(marks).toEqual([]);
  });
});

describe('arc mark data matches the slice it draws (#160)', () => {
  const arcs = (data: Record<string, unknown>[]) =>
    compileChart(
      {
        mark: 'arc',
        data,
        encoding: {
          theta: { field: 'amount', type: 'quantitative' },
          color: { field: 'name', type: 'nominal' },
        },
      },
      { width: 400, height: 300 },
    ).marks.filter((mark) => mark.type === 'arc');

  it('carries the total for a repeated category', () => {
    const marks = arcs([
      { name: 'A', amount: 1 },
      { name: 'A', amount: 2 },
      { name: 'B', amount: 4 },
    ]);
    const a = marks.find((mark) => mark.aria.label?.startsWith('A:'));
    expect(a?.aria.label).toBe('A: 3 (42.9%)');
    expect(a?.data).toEqual({ name: 'A', amount: 3 });
  });

  it('keeps the source row for a single-row slice', () => {
    const rows = [
      { name: 'A', amount: 1, note: 'x' },
      { name: 'B', amount: 4, note: 'y' },
    ];
    const b = arcs(rows).find((mark) => mark.aria.label?.startsWith('B:'));
    expect(b?.data).toBe(rows[1]);
  });

  it('carries the pooled total under the encoded fields for Other', () => {
    const tail = Array.from({ length: 12 }, (_, i) => ({ name: `t${i}`, amount: 0.1 }));
    const other = arcs([{ name: 'A', amount: 99 }, ...tail]).find((mark) =>
      mark.aria.label?.startsWith('Other:'),
    );
    expect(other?.data).toEqual({ name: 'Other', amount: expect.closeTo(1.2, 10) });
  });
});
