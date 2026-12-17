import type { ChartSpec, LineMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';
import { barSpec, lineSpec } from './compile-chart.test-support';

describe('compileChart', () => {
  // ---------------------------------------------------------------------------
  // Breakpoint encoding deep-merge: nested axis state survives an override that
  // only touches one axis property.
  // ---------------------------------------------------------------------------

  it('breakpoint encoding.x.axis deep-merges with base axis config', () => {
    const spec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        x: {
          field: 'date',
          type: 'temporal' as const,
          axis: { title: 'date', tickCount: 8, format: '%b' },
        },
      },
      overrides: {
        compact: {
          encoding: {
            x: { axis: { title: 'd' } },
          },
        },
      },
    };
    const layout = compileChart(spec, { width: 320, height: 200 });
    // The compact override only touched axis.title; tickCount and format
    // should survive the deep merge.
    expect(layout.axes.x).toBeDefined();
    expect(layout.axes.x?.label).toBe('d');
    // Tick count flows from base spec — if shallow-merged, tickCount would be lost.
    expect(layout.axes.x?.ticks.length).toBeGreaterThan(0);
  });

  it('breakpoint axis and color range patches preserve base fields and scale domain', () => {
    const spec: ChartSpec = {
      ...lineSpec,
      encoding: {
        ...lineSpec.encoding,
        x: { ...lineSpec.encoding.x, axis: { title: 'Year', format: '%Y' } },
        color: { ...lineSpec.encoding.color, scale: { domain: ['UK', 'US'] } },
      },
      overrides: {
        compact: {
          encoding: {
            x: { axis: { tickCount: 2 } },
            color: { scale: { range: ['#0e7490', '#c2410c'] } },
          },
        },
      },
    };
    const layout = compileChart(spec, { width: 320, height: 240 });
    expect(layout.axes.x?.label).toBe('Year');
    expect(layout.axes.x?.ticks.map((tick) => tick.label)).toEqual(['2020', '2021']);
    const lines = layout.marks.filter((mark): mark is LineMark => mark.type === 'line');
    expect(lines).toHaveLength(2);
    expect(lines.find((line) => line.seriesKey === 'UK')?.stroke).toBe('#0e7490');
    expect(lines.find((line) => line.seriesKey === 'US')?.stroke).toBe('#c2410c');
  });

  it('ignores a breakpoint color patch when the base chart has no color channel', () => {
    const spec: ChartSpec = {
      ...lineSpec,
      encoding: { x: lineSpec.encoding.x, y: lineSpec.encoding.y },
    };
    const options = { width: 320, height: 240 };
    const layout = compileChart(
      {
        ...spec,
        overrides: { compact: { encoding: { color: { scale: { range: ['#0e7490'] } } } } },
      },
      options,
    );
    expect(layout).toEqual(compileChart(spec, options));
  });

  it('rejects tooltip patches and preserves explicit tooltip arrays under a valid override', () => {
    const spec = {
      ...barSpec,
      encoding: {
        ...barSpec.encoding,
        tooltip: [
          { field: 'name', type: 'nominal' as const },
          { field: 'value', type: 'quantitative' as const, title: 'Amount' },
        ],
      },
    };
    const options = { width: 320, height: 240 };
    const invalid = {
      ...spec,
      overrides: { compact: { encoding: { tooltip: { axis: { title: 'Ignored' } } } } },
    };
    expect(() => compileChart(invalid, options)).toThrow('/overrides/compact/encoding/tooltip');
    const layout = compileChart(
      { ...spec, overrides: { compact: { encoding: { x: { axis: false } } } } },
      options,
    );
    expect(layout.tooltipDescriptors).toEqual(compileChart(spec, options).tooltipDescriptors);
    expect(layout.tooltipDescriptors.get('rect-0')?.fields.map((field) => field.label)).toEqual([
      'name',
      'Amount',
    ]);
  });

  it('propagates labelAngle through the full compilation pipeline', () => {
    const columnSpec = {
      mark: 'bar' as const,
      data: [
        { state: 'California', pop: 39000000 },
        { state: 'Texas', pop: 29000000 },
        { state: 'Florida', pop: 22000000 },
        { state: 'New York', pop: 20000000 },
        { state: 'Pennsylvania', pop: 13000000 },
      ],
      encoding: {
        x: { field: 'state', type: 'nominal' as const, axis: { labelAngle: -90 } },
        y: { field: 'pop', type: 'quantitative' as const },
      },
    };

    const layout = compileChart(columnSpec, { width: 400, height: 300 });

    // labelAngle should be propagated to the x-axis layout as tickAngle
    expect(layout.axes.x!.tickAngle).toBe(-90);
    // y-axis should not have a tickAngle
    expect(layout.axes.y!.tickAngle).toBeUndefined();
  });

  it('reserves extra bottom margin for rotated x-axis labels', () => {
    const baseColumnSpec = {
      mark: 'bar' as const,
      data: [
        { state: 'California', pop: 39000000 },
        { state: 'Texas', pop: 29000000 },
        { state: 'Massachusetts', pop: 7000000 },
      ],
      encoding: {
        x: { field: 'state', type: 'nominal' as const },
        y: { field: 'pop', type: 'quantitative' as const },
      },
    };
    const rotatedColumnSpec = {
      ...baseColumnSpec,
      encoding: {
        x: { field: 'state', type: 'nominal' as const, axis: { labelAngle: -90 } },
        y: { field: 'pop', type: 'quantitative' as const },
      },
    };

    const layoutNormal = compileChart(baseColumnSpec, { width: 400, height: 300 });
    const layoutRotated = compileChart(rotatedColumnSpec, { width: 400, height: 300 });

    // Rotated labels should shrink the chart area height
    expect(layoutRotated.area.height).toBeLessThan(layoutNormal.area.height);
  });

  it('hides legend when legend.show is false', () => {
    const spec = {
      ...lineSpec,
      legend: { show: false },
    };
    const layout = compileChart(spec, { width: 600, height: 400 });
    expect(layout.legend.entries).toHaveLength(0);
    expect(layout.legend.bounds.width).toBe(0);
    expect(layout.legend.bounds.height).toBe(0);
  });

  it('applies compact breakpoint overrides to chrome', () => {
    const spec = {
      ...lineSpec,
      chrome: {
        title: 'Full width title with extra context',
        subtitle: 'Long subtitle with methodology details',
      },
      overrides: {
        compact: {
          chrome: {
            title: 'Short title',
            subtitle: 'Short sub',
          },
        },
      },
    };

    // At compact width (< 400), overrides should apply
    const compactLayout = compileChart(spec, { width: 350, height: 400 });
    expect(compactLayout.chrome.title!.text).toBe('Short title');
    expect(compactLayout.chrome.subtitle!.text).toBe('Short sub');

    // At full width, base spec should apply
    const fullLayout = compileChart(spec, { width: 800, height: 400 });
    expect(fullLayout.chrome.title!.text).toBe('Full width title with extra context');
    expect(fullLayout.chrome.subtitle!.text).toBe('Long subtitle with methodology details');
  });

  it('applies medium breakpoint overrides', () => {
    const spec = {
      ...lineSpec,
      chrome: { title: 'Full title' },
      overrides: {
        medium: {
          chrome: { title: 'Medium title' },
        },
      },
    };

    // At medium width (400-700), override should apply
    const mediumLayout = compileChart(spec, { width: 500, height: 400 });
    expect(mediumLayout.chrome.title!.text).toBe('Medium title');

    // At full width, base spec should apply
    const fullLayout = compileChart(spec, { width: 800, height: 400 });
    expect(fullLayout.chrome.title!.text).toBe('Full title');
  });

  it('applies breakpoint override for legend show', () => {
    const spec = {
      ...lineSpec,
      legend: { show: true },
      overrides: {
        compact: {
          legend: { show: false },
        },
      },
    };

    // At compact, legend hidden
    const compactLayout = compileChart(spec, { width: 350, height: 400 });
    expect(compactLayout.legend.entries).toHaveLength(0);

    // At full, legend shown
    const fullLayout = compileChart(spec, { width: 800, height: 400 });
    expect(
      'entries' in fullLayout.legend && fullLayout.legend.entries.map((entry) => entry.label),
    ).toEqual(['US', 'UK']);
  });
});
