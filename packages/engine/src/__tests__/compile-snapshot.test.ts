/**
 * Integration snapshots for the complete compiled chart contract.
 *
 * Compiles four representative ChartSpecs that exercise the extracted paths
 * (legend-heavy, clipped-domain, gradient and annotated) and snapshots the full
 * ChartLayout. These began as the Step 7 extraction oracle; subsequent intended
 * contract changes are reviewed alongside focused semantic and visual tests.
 *
 * Non-serializable fields (Map, Function) are normalized into plain structures
 * so the snapshot can round-trip through the default serializer.
 */

import type { ChartLayout } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';

// Match the map snapshots' six decimal places. Subpixel arithmetic can differ
// in the last few digits when a sum is regrouped. Keep nonfinite values visible.
expect.addSnapshotSerializer({
  test: (value) => typeof value === 'number' && Number.isFinite(value) && !Number.isInteger(value),
  serialize: (value: number) => String(Number(value.toFixed(6))),
});

type AxisTick = { label?: string; value?: unknown; position?: unknown };
type AxisShape = Record<string, unknown> & { ticks?: AxisTick[] };

/**
 * Whether an axis carries temporal (Date) ticks. D3 time scales produce
 * midnight-local Date objects, so tick positions and values shift by hours
 * between macOS (CDT/PDT) and Linux CI (UTC). We strip temporal axes from
 * the main snapshot and assert their labels separately.
 */
function isTemporalAxis(axis: AxisShape | undefined): boolean {
  return Array.isArray(axis?.ticks) && axis.ticks.some((t) => t.value instanceof Date);
}

/** Convert ChartLayout into a fully serializable shape for snapshot comparison. */
function serializeLayout(
  layout: ChartLayout,
  { stripTemporalAxes = false } = {},
): Record<string, unknown> {
  const { tooltipDescriptors, measureText: _measure, ...rest } = layout;
  const axes = rest.axes as { x?: AxisShape; y?: AxisShape } | undefined;

  let serializedAxes = axes;
  if (axes && stripTemporalAxes) {
    serializedAxes = {
      ...axes,
      x: isTemporalAxis(axes.x) ? undefined : axes.x,
      y: isTemporalAxis(axes.y) ? undefined : axes.y,
    };
  }

  return {
    ...rest,
    axes: serializedAxes,
    tooltipDescriptors: Array.from(tooltipDescriptors.entries()),
  };
}

describe('compileChart snapshot (Step 7 oracle)', () => {
  it('legend-heavy multi-series line chart', () => {
    const spec = {
      mark: 'line' as const,
      data: [
        { date: '2020-01-01', value: 10, country: 'US' },
        { date: '2021-01-01', value: 40, country: 'US' },
        { date: '2020-01-01', value: 15, country: 'UK' },
        { date: '2021-01-01', value: 35, country: 'UK' },
        { date: '2020-01-01', value: 8, country: 'FR' },
        { date: '2021-01-01', value: 22, country: 'FR' },
        { date: '2020-01-01', value: 12, country: 'DE' },
        { date: '2021-01-01', value: 28, country: 'DE' },
      ],
      encoding: {
        x: { field: 'date', type: 'temporal' as const },
        y: { field: 'value', type: 'quantitative' as const },
        color: { field: 'country', type: 'nominal' as const },
      },
      chrome: {
        title: 'GDP Growth',
        subtitle: 'Four-country comparison',
        source: 'World Bank',
      },
      legend: { show: true },
      watermark: false,
    };

    const layout = compileChart(spec, { width: 800, height: 500 });

    // Temporal x-axis positions shift with timezone (macOS CDT vs Linux UTC),
    // so we strip it from the structural snapshot and assert just the labels.
    expect(serializeLayout(layout, { stripTemporalAxes: true })).toMatchSnapshot();

    // Date-only strings sit on UTC midnights, so the labels are the same in every zone.
    const xAxes = (layout.axes as { x?: AxisShape } | undefined)?.x;
    const tickLabels = (xAxes?.ticks ?? []).map((t: AxisTick) => t.label);
    expect(tickLabels).toEqual(['2020', 'Apr 2020', 'Jul 2020', 'Oct 2020', '2021']);
  });

  it('clipped-domain bar chart (data outside scale.domain filtered)', () => {
    const spec = {
      mark: 'bar' as const,
      data: [
        { name: 'A', value: 10 },
        { name: 'B', value: 25 },
        { name: 'C', value: 40 },
        { name: 'D', value: 75 },
        { name: 'E', value: 90 },
      ],
      encoding: {
        x: {
          field: 'value',
          type: 'quantitative' as const,
          scale: { domain: [0, 50], clip: true },
        },
        y: { field: 'name', type: 'nominal' as const },
      },
      chrome: {
        title: 'Clipped Values',
      },
      watermark: false,
    };

    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(serializeLayout(layout)).toMatchSnapshot();
  });

  it('watermarked column chart with gradient fill', () => {
    const spec = {
      mark: {
        type: 'bar' as const,
        fill: {
          gradient: 'linear' as const,
          stops: [
            { offset: 0, color: '#ff0000' },
            { offset: 1, color: '#0000ff' },
          ],
        },
      },
      data: [
        { category: 'A', score: 30 },
        { category: 'B', score: 55 },
        { category: 'C', score: 70 },
        { category: 'D', score: 45 },
      ],
      encoding: {
        x: { field: 'category', type: 'nominal' as const },
        y: { field: 'score', type: 'quantitative' as const },
      },
      chrome: {
        title: 'Gradient Columns',
        source: 'Test data',
        byline: 'By the engine',
      },
      watermark: true,
    };

    const options = { width: 600, height: 400 };
    const legacy = {
      ...spec,
      mark: { type: 'bar', fill: { type: 'linear', stops: spec.mark.fill.stops } },
    };
    expect(() => compileChart(legacy as unknown as typeof spec, options)).toThrow(
      'Invalid spec:\n/mark/fill/gradient: Missing required field "gradient" at /mark/fill\n/mark/fill/type: Unknown field "type" at /mark/fill',
    );
    const layout = compileChart(spec, options);
    expect(serializeLayout(layout)).toMatchSnapshot();
  });

  it('annotated scatter with auto, pinned, reference and range annotations', () => {
    const spec = {
      mark: { type: 'point', trendline: true } as const,
      data: Array.from({ length: 12 }, (_, i) => ({ x: i * 10, y: (i * 37) % 100 })),
      encoding: {
        x: { field: 'x', type: 'quantitative' as const },
        y: { field: 'y', type: 'quantitative' as const },
      },
      chrome: { title: 'Annotated scatter' },
      annotations: [
        { id: 'auto', type: 'text' as const, x: 30, y: 11, text: 'Automatic callout', priority: 1 },
        {
          id: 'pinned',
          type: 'text' as const,
          x: 70,
          y: 59,
          text: 'Pinned callout',
          subtitle: 'with a subtitle',
          connector: 'curve' as const,
          offset: { dx: -60, dy: -50 },
        },
        {
          id: 'target',
          type: 'refline' as const,
          y: 50,
          label: 'Target',
          labelPlacement: 'outside' as const,
        },
        {
          id: 'event',
          type: 'refline' as const,
          x: 40,
          label: 'Policy change',
          labelPlacement: 'outside' as const,
        },
        { id: 'band', type: 'range' as const, x1: 80, x2: 100, label: 'Forecast' },
      ],
      watermark: false,
    };

    const layout = compileChart(spec, { width: 640, height: 420 });
    expect(serializeLayout(layout)).toMatchSnapshot();
  });
});
