import { scaleLinear, scaleLog } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type { NormalizedChartSpec } from '../compiler/types';
import { computeAxes } from '../layout/axes';
import { buildContinuousTicks } from '../layout/axes/ticks';
import type { ResolvedScale } from '../layout/scales';
import { computeScales } from '../layout/scales';
import { fullStrategy, lineSpec, theme } from './axes.test-support';

function makeLogScale(domain: [number, number], base = 10): ResolvedScale {
  const scale = scaleLog().domain(domain).range([400, 0]);
  scale.base(base);
  return {
    scale,
    type: 'log',
    channel: {
      field: 'value',
      type: 'quantitative',
      scale: base !== 10 ? { base } : undefined,
    },
  } as ResolvedScale;
}

describe('buildContinuousTicks — log scale power filtering', () => {
  it('returns only power-of-10 ticks for [5, 25000] at tickCount 5', () => {
    const resolved = makeLogScale([5, 25000]);
    const ticks = buildContinuousTicks(resolved, 5);
    const values = ticks.map((t) => t.value as number);
    // Should be exactly the powers of 10 in domain: 10, 100, 1000, 10000
    expect(values).toEqual([10, 100, 1000, 10000]);
  });

  it('returns only power-of-10 ticks for [1, 1000000] at tickCount 5', () => {
    const resolved = makeLogScale([1, 1_000_000]);
    const ticks = buildContinuousTicks(resolved, 5);
    const values = ticks.map((t) => t.value as number);
    // Assert invariants rather than exact output: every tick is a power of 10,
    // and we get at least 5 (the domain spans 6 decades).
    for (const v of values) {
      const exp = Math.log10(v);
      expect(Math.abs(exp - Math.round(exp))).toBeLessThan(1e-9);
    }
    expect(values.length).toBeGreaterThanOrEqual(5);
  });

  it('returns only powers-of-2 for [1, 64] base-2 at tickCount 5', () => {
    const resolved = makeLogScale([1, 64], 2);
    const ticks = buildContinuousTicks(resolved, 5);
    const values = ticks.map((t) => t.value as number);
    expect(values).toEqual([1, 2, 4, 8, 16, 32, 64]);
  });

  it('handles fractional powers for [0.001, 100] at tickCount 5', () => {
    const resolved = makeLogScale([0.001, 100]);
    const ticks = buildContinuousTicks(resolved, 5);
    const values = ticks.map((t) => t.value as number);
    // Tolerance check prevents floating-point false negatives on 0.001, 0.01, 0.1
    expect(values).toEqual([0.001, 0.01, 0.1, 1, 10, 100]);
  });

  it('still produces ticks at tickCount 3 (regression guard)', () => {
    const resolved = makeLogScale([1, 1000]);
    const ticks = buildContinuousTicks(resolved, 3);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    const values = ticks.map((t) => t.value as number);
    // Every value must be a power of 10
    for (const v of values) {
      const exp = Math.log10(v);
      expect(Math.abs(exp - Math.round(exp))).toBeLessThan(1e-6);
    }
  });

  it('does not over-filter linear scales with the same domain', () => {
    const scale = scaleLinear().domain([5, 25000]).range([400, 0]);
    const resolved: ResolvedScale = {
      scale,
      type: 'linear',
      channel: { field: 'value', type: 'quantitative' },
    } as ResolvedScale;
    const ticks = buildContinuousTicks(resolved, 5);
    // Linear scale should return normal D3 ticks — not just power-of-10 values
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    // At least one tick should NOT be a power of 10 (e.g. 5000, 10000, 15000, 20000, 25000)
    const values = ticks.map((t) => t.value as number);
    const nonPowerOf10 = values.filter((v) => {
      if (v <= 0) return true;
      const exp = Math.log10(v);
      return Math.abs(exp - Math.round(exp)) >= 0.01;
    });
    expect(nonPowerOf10.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Compact temporal tick formats: pinned pre-change behavior
// ---------------------------------------------------------------------------
// These two tests pin the exact tick labels produced BEFORE the compact
// temporal format rung lands in fitContinuousTicks. They must stay green
// through that change:
// - wide desktop axes have room for full-format labels, so compact never fires
// - temporal y ticks are never compact (planner/renderer gutter agreement;
//   see plans/compact-temporal-ticks.md)

describe('compact temporal ticks: pinned pre-change output', () => {
  const monthlyData = Array.from({ length: 12 }, (_, i) => ({
    date: `2025-${String(i + 1).padStart(2, '0')}-01`,
    value: 100 + i * 10,
  }));

  const monthlySpec: NormalizedChartSpec = {
    ...lineSpec,
    data: monthlyData,
  };

  it('desktop unchanged: monthly temporal x at ~900px keeps full-format labels', () => {
    const wideArea = { x: 50, y: 50, width: 900, height: 300 };
    const scales = computeScales(monthlySpec, wideArea, monthlySpec.data);
    const axes = computeAxes(scales, wideArea, fullStrategy, theme);

    expect(axes.x!.ticks.map((t) => t.label)).toEqual(['2025', 'Apr 2025', 'Jul 2025', 'Oct 2025']);
  });

  it('temporal y-axis unaffected: labels at ~360px stay full-format', () => {
    const ySpec: NormalizedChartSpec = {
      ...monthlySpec,
      markType: 'point',
      markDef: { type: 'point' },
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'date', type: 'temporal' },
      },
    };
    const narrowArea = { x: 40, y: 40, width: 360, height: 300 };
    const scales = computeScales(ySpec, narrowArea, ySpec.data);
    const axes = computeAxes(scales, narrowArea, fullStrategy, theme);

    expect(axes.y!.ticks.map((t) => t.label)).toEqual(['2025', 'Apr 2025', 'Jul 2025', 'Oct 2025']);
  });

  it('temporal y-axis stays full-format even at starved heights (fallback path)', () => {
    // Regression guard for the fallback path: compact is x-axis-only (the
    // planner/renderer y pair must format identically), so even a height so
    // short that fitContinuousTicks falls through to thinning must keep the
    // year on every label — never a bare compact month like 'Oct'.
    const ySpec: NormalizedChartSpec = {
      ...monthlySpec,
      markType: 'point',
      markDef: { type: 'point' },
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'date', type: 'temporal' },
      },
    };
    const starvedArea = { x: 40, y: 40, width: 360, height: 55 };
    const scales = computeScales(ySpec, starvedArea, ySpec.data);
    const axes = computeAxes(scales, starvedArea, fullStrategy, theme);

    const labels = axes.y!.ticks.map((t) => t.label);
    expect(labels.length).toBeGreaterThanOrEqual(2);
    for (const label of labels) {
      expect(label).toMatch(/\d{4}/);
    }
  });
});

// ---------------------------------------------------------------------------
// Compact temporal tick formats: the fitting rung
// ---------------------------------------------------------------------------
// When full-format labels overlap on a temporal x-axis, fitContinuousTicks
// tries the compact format table at the SAME count before dropping ticks.
// Pre-change counts below were measured by running these exact inputs against
// the unmodified engine (git stash) — see plans/compact-temporal-ticks.md.

describe('compact temporal ticks: fitting rung', () => {
  const monthlySpecOver = (
    months: number,
    axis?: Record<string, unknown>,
  ): NormalizedChartSpec => ({
    ...lineSpec,
    data: Array.from({ length: months }, (_, i) => ({
      date: `2025-${String(i + 1).padStart(2, '0')}-01`,
      value: 100 + i * 10,
    })),
    encoding: {
      x: { field: 'date', type: 'temporal', ...(axis ? { axis } : {}) },
      y: { field: 'value', type: 'quantitative' },
    },
  });

  const xLabelsAt = (spec: NormalizedChartSpec, width: number): string[] => {
    const area = { x: 40, y: 40, width, height: 300 };
    const scales = computeScales(spec, area, spec.data);
    const axes = computeAxes(scales, area, fullStrategy, theme);
    return axes.x!.ticks.map((t) => t.label);
  };

  const COMPACT_MONTH = /^[A-Z][a-z]{2}$/; // 'Feb'
  const FULL_MONTH = /^[A-Z][a-z]{2} \d{4}$/; // 'Feb 2025'
  const YEAR_ONLY = /^\d{4}$/; // year-boundary tick, same in both tables

  it('keeps more ticks than pre-change when full labels overlap (Jan-Dec 2025 at 160px)', () => {
    const labels = xLabelsAt(monthlySpecOver(12), 160);

    // Pre-change output at this width: ['2025', 'Oct 2025'] — the overlap
    // forced a count step-down to 2. Compact keeps all 4 quarterly ticks.
    expect(labels).toEqual(['2025', 'Apr', 'Jul', 'Oct']);
    expect(labels.length).toBeGreaterThan(2);

    // No label carries a year except year-boundary ticks.
    for (const label of labels) {
      if (/\d{4}/.test(label)) expect(label).toMatch(YEAR_ONLY);
    }
  });

  it('renders bare compact months at monthly tick granularity (Jan-Apr 2025 at 160px)', () => {
    // End the domain mid-April: a domain ending exactly on Apr 1 includes the
    // Apr tick only when the runner's timezone is UTC (local time scales place
    // month boundaries at local midnight, so negative offsets push Apr 1 past
    // the domain end).
    const base = monthlySpecOver(4);
    const spec = { ...base, data: [...base.data, { date: '2025-04-15', value: 145 }] };
    const labels = xLabelsAt(spec, 160);

    // Pre-change output at this width: ['2025', 'Mar 2025'] (2 ticks).
    expect(labels).toEqual(['2025', 'Feb', 'Mar', 'Apr']);
    expect(labels).toContain('Feb');
  });

  it('refit stays internally consistent when D3 overshoots the requested count', () => {
    // Jan-May 2025: D3 returns 5 monthly ticks for a request of 3 (> the 1.5x
    // overshoot tolerance), forcing the refit loop. Whatever count/format the
    // loop lands on, the returned set must be ONE format family — never a mix
    // of 'Feb' and 'Mar 2025'.
    const spec = monthlySpecOver(5);
    for (const width of [100, 140, 180, 240]) {
      const labels = xLabelsAt(spec, width);
      const monthLabels = labels.filter((l) => !YEAR_ONLY.test(l));
      expect(monthLabels.length, `width ${width}`).toBeGreaterThan(0);
      const allCompact = monthLabels.every((l) => COMPACT_MONTH.test(l));
      const allFull = monthLabels.every((l) => FULL_MONTH.test(l));
      expect(
        allCompact || allFull,
        `mixed format families at width ${width}: ${JSON.stringify(labels)}`,
      ).toBe(true);
    }
  });

  it('explicit axis.format wins over compact at narrow width', () => {
    const labels = xLabelsAt(monthlySpecOver(12, { format: '%Y-%m' }), 160);

    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(label).toMatch(/^\d{4}-\d{2}$/);
    }
    expect(labels).toEqual(['2025-01', '2025-10']);
  });
});
