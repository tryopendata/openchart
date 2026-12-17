import { resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import type { NormalizedChartSpec } from '../../../compiler/types';
import { computeScales } from '../../../layout/scales';
import { computePieMarks } from '../compute';
import { computePieLabels } from '../labels';
import {
  chartArea,
  fullStrategy,
  makeBasicPieSpec,
  makeDonutSpec,
  makeSmallSlicePieSpec,
} from './pie.test-support';

// ---------------------------------------------------------------------------
// computePieMarks tests
// ---------------------------------------------------------------------------

describe('computePieMarks', () => {
  describe('basic pie', () => {
    it('produces ArcMarks for each category', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      expect(marks.map((m) => [m.type, m.key, m.data, m.aria.label])).toEqual([
        ['arc', 'A', { category: 'A', value: 40 }, 'A: 40 (40%)'],
        ['arc', 'B', { category: 'B', value: 30 }, 'B: 30 (30%)'],
        ['arc', 'C', { category: 'C', value: 20 }, 'C: 20 (20%)'],
        ['arc', 'D', { category: 'D', value: 10 }, 'D: 10 (10%)'],
      ]);
      // The slices tile the circle in order, each spanning its share of it.
      expect(marks[0].startAngle).toBe(0);
      expect(marks[3].endAngle).toBeCloseTo(2 * Math.PI, 9);
      expect(marks).toHaveLength(4);
      marks.forEach((mark, i) => {
        if (i > 0) expect(mark.startAngle).toBe(marks[i - 1].endAngle);
        const share = [0.4, 0.3, 0.2, 0.1][i];
        expect(Math.abs(mark.endAngle - mark.startAngle - share * 2 * Math.PI)).toBeLessThan(0.02);
      });
    });

    it('arc paths are non-empty strings', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      expect(marks).toHaveLength(4);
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

      expect(marks.map((mark) => mark.innerRadius)).toEqual([0, 0, 0, 0]);
    });

    it('arcs are separated by a 1.5px stroke in the canvas color', () => {
      const spec = makeBasicPieSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);

      // No theme in hand: the separator falls back to white.
      expect(marks.map((mark) => [mark.stroke, mark.strokeWidth])).toEqual(
        Array(4).fill(['#ffffff', 1.5]),
      );

      const darkMarks = computePieMarks(
        spec,
        scales,
        chartArea,
        fullStrategy,
        0,
        resolveTheme({ colors: { background: '#0b0f14' } }),
      );
      expect(darkMarks.map((mark) => mark.stroke)).toEqual(Array(4).fill('#0b0f14'));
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

      expect(marks).toHaveLength(4);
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
      expect(marks.map((m) => [m.key, m.aria.label])).toEqual([
        ['Big', 'Big: 90 (90%)'],
        ['Medium', 'Medium: 7 (7%)'],
        ['Other', 'Other: 3 (3%)'],
      ]);
    });
  });

  describe('donut variant', () => {
    it('donut has positive inner radius', () => {
      const spec = makeDonutSpec();
      const scales = computeScales(spec, chartArea, spec.data);
      const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0.6);

      expect(marks).toHaveLength(spec.data.length);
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

      expect(marks).toHaveLength(spec.data.length);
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
      expect(marks).toHaveLength(spec.data.length);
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

    expect(labels.map((l) => [l.text, l.index, l.visible])).toEqual([
      ['A 40%', 0, true],
      ['B 30%', 1, true],
      ['C 20%', 2, true],
      ['D 10%', 3, true],
    ]);
  });

  it('labels have connector lines to centroids', () => {
    const spec = makeBasicPieSpec();
    const scales = computeScales(spec, chartArea, spec.data);
    const marks = computePieMarks(spec, scales, chartArea, fullStrategy, 0);
    const labels = computePieLabels(marks, chartArea);

    const visibleLabels = labels.filter((l) => l.visible);
    expect(visibleLabels).toHaveLength(4);
    for (const label of visibleLabels) {
      // Runs from the label to its own slice's centroid.
      expect(label.connector!.from).toEqual({ x: label.x, y: label.y });
      expect(label.connector!.to).toEqual(marks[label.index!].centroid);
    }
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
