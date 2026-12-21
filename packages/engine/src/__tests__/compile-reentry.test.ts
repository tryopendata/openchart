import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Count compile entries through the normalize stage every chart
// compile passes exactly once. A re-entered compile shows up as a second call.
// Pass-through wrapper: a re-entered compile returns the same layout, so the
// entry count is the only direct signal for this single-pass invariant.
const entries = vi.hoisted(() => ({ count: 0 }));
vi.mock('../compiler/chart-kind', async (importOriginal) => {
  const original = await importOriginal<typeof import('../compiler/chart-kind')>();
  return {
    ...original,
    normalizeCheckedChart: (...args: Parameters<typeof original.normalizeCheckedChart>) => {
      entries.count++;
      return original.normalizeCheckedChart(...args);
    },
  };
});

const { compileChart, compileLayer } = await import('../compile');

const annotated: ChartSpec = {
  mark: 'line',
  data: [
    { x: 0, y: 1 },
    { x: 1, y: 3 },
    { x: 2, y: 2 },
  ],
  encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
  chrome: { title: 'Annotated', source: 'Source' },
  annotations: [
    { type: 'text', x: 1, y: 3, text: 'Peak' },
    { type: 'text', x: 2, y: 2, text: 'Settles' },
  ],
};

const shortFacet: ChartSpec = {
  mark: 'point',
  data: ['A', 'B', 'C', 'D'].flatMap((group) => [
    { x: 0, y: 0, group },
    { x: 10, y: 10, group },
  ]),
  encoding: {
    x: { field: 'x', type: 'quantitative' },
    y: { field: 'y', type: 'quantitative' },
    facet: { field: 'group', type: 'nominal', columns: 1 },
  },
  chrome: { title: 'Short facet', source: 'Source' },
  annotations: [
    { type: 'text', x: 3, y: 3, text: 'First' },
    { type: 'text', x: 6, y: 6, text: 'Second' },
  ],
};

const dualAxis: LayerSpec = {
  resolve: { scale: { y: 'independent' } },
  endpointLabels: { content: 'label' },
  annotations: [
    { type: 'text', x: 'Jan', y: 120, text: 'Bars start' },
    { type: 'text', x: 'Feb', y: 140, text: 'Bars end' },
  ],
  layer: [
    {
      mark: 'bar',
      data: [
        { x: 'Jan', y: 100 },
        { x: 'Feb', y: 150 },
      ],
      encoding: { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } },
    },
    {
      mark: 'line',
      data: [
        { x: 'Jan', y: 2, s: 'Alpha' },
        { x: 'Feb', y: 5, s: 'Alpha' },
        { x: 'Jan', y: 6, s: 'Beta' },
        { x: 'Feb', y: 4, s: 'Beta' },
      ],
      encoding: {
        x: { field: 'x', type: 'ordinal' },
        y: { field: 'y', type: 'quantitative' },
        color: { field: 's', type: 'nominal' },
      },
    },
  ],
};

beforeEach(() => {
  entries.count = 0;
});

/** Annotated chart that also trips one sugar and one normalize warning. */
const warned = {
  ...annotated,
  $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
  encoding: { ...annotated.encoding, y: { field: 'y' } },
} as unknown as ChartSpec;

describe('single-pass compile', () => {
  it('enters compile once for an annotated chart with an edit reserve', () => {
    const layout = compileChart(annotated, { width: 600, height: 400, stableNoteBand: true });
    expect(layout.chrome.noteBandHeight).toBeGreaterThan(0);
    expect(entries.count).toBe(1);
  });

  it('enters compile once when notes fold and grow the figure late', () => {
    const crowded = {
      ...annotated,
      responsive: { autoThin: true },
      annotations: [2, 3, 4, 5, 6, 7].map((x) => ({
        type: 'text' as const,
        x: 1 + x / 10,
        y: 2 + x / 10,
        text: `A long explanatory callout ${x}`,
      })),
    } as ChartSpec;
    const layout = compileChart(crowded, { width: 390, height: 400 });
    expect(layout.chrome.footnotes?.length).toBeGreaterThan(0);
    expect(layout.chrome.grownHeight).toBeCloseTo(layout.chrome.noteBandHeight!, 8);
    expect(entries.count).toBe(1);
  });

  it('re-solves a short facet at its grown height inside one compile', () => {
    const layout = compileChart(shortFacet, { width: 390, height: 200 });
    expect(layout.chrome.grownHeight).toBeGreaterThan(0);
    expect(entries.count).toBe(1);
  });

  it('reuses the two prepared leaves while measuring and freezing dual axes', () => {
    const layer = dualAxis.layer.map((leaf) => ({
      ...leaf,
      transform: [{ calculate: { op: '*', field: 'y', value: 2 }, as: 'y' }],
    }));
    const layout = compileLayer({ ...dualAxis, layer } as LayerSpec, { width: 640, height: 400 });
    expect(layout.marks.filter((m) => m.type === 'rect').map((m) => m.data?.y)).toEqual([200, 300]);
    expect(
      layout.marks.filter((m) => m.type === 'line').map((m) => m.dataPoints?.map((p) => p.datum.y)),
    ).toEqual([
      [4, 10],
      [12, 8],
    ]);
    expect(entries.count).toBe(2);
  });

  it('emits dual-axis leaf warnings once', () => {
    const warnings: string[] = [];
    const [bars, lines] = dualAxis.layer as ChartSpec[];
    compileLayer(
      {
        ...dualAxis,
        layer: [
          { ...bars, encoding: { ...bars.encoding, y: { field: 'y' } } } as ChartSpec,
          { ...lines, encoding: { ...lines.encoding, y: { field: 'y' } } } as ChartSpec,
        ],
      },
      { width: 640, height: 400, onWarn: (m) => warnings.push(m) },
    );
    // One per leaf: the primary (bars) and the secondary (lines) each infer y.
    expect(warnings.filter((m) => m.includes('Inferred encoding.y.type'))).toHaveLength(2);
  });

  it('emits sugar and normalize warnings once for an annotated chart', () => {
    const warnings: string[] = [];
    compileChart(warned, { width: 600, height: 400, onWarn: (m) => warnings.push(m) });
    expect(warnings.filter((m) => m.includes('$schema'))).toHaveLength(1);
    expect(warnings.filter((m) => m.includes('Inferred encoding.y.type'))).toHaveLength(1);
  });
});

describe('note overflow without re-entry', () => {
  // Ordinals now occupy a fixed column. Simulate a font loading after the
  // reserve was measured so the same body needs more lines when rendered.
  function changingMetrics() {
    let loaded = false;
    return (text: string, fontSize: number) => {
      const wider = loaded && text.includes(' ');
      if (text.includes('number 5')) loaded = true;
      return { width: text.length * fontSize * (wider ? 1.8 : 0.55), height: fontSize };
    };
  }
  const crowded: ChartSpec = {
    ...annotated,
    data: Array.from({ length: 8 }, (_, x) => ({ x, y: x % 3 })),
    annotations: Array.from({ length: 6 }, (_, x) => ({
      type: 'text' as const,
      x,
      y: x % 3,
      text: `Callout number ${x} with words`,
    })),
  };

  it('grows the figure by the overflow when notes sit outside the budget', () => {
    const layout = compileChart(crowded, {
      width: 200,
      height: 500,
      measureText: changingMetrics(),
    });
    expect(entries.count).toBe(1);
    expect(layout.chrome.footnotes?.length ?? 0).toBeGreaterThan(1);
    const band = layout.chrome.noteBandHeight!;
    const monotone = compileChart(crowded, {
      width: 200,
      height: 500,
      measureText: (text, fontSize) => ({ width: text.length * fontSize * 0.55, height: fontSize }),
    });
    // The overflow grew only the figure; the plot stayed where the reserve put it.
    expect(band).toBeGreaterThan(monotone.chrome.noteBandHeight!);
    expect(layout.area).toEqual(monotone.area);
    expect(layout.dimensions.height).toBeCloseTo(500 + band, 8);
    expect(layout.chrome.grownHeight).toBeCloseTo(band, 8);
  });

  it('keeps a subtract figure fixed and reports the overflow', () => {
    const diagnostics: string[] = [];
    const layout = compileChart(
      { ...crowded, chromeLayout: 'subtract' },
      {
        width: 200,
        height: 500,
        measureText: changingMetrics(),
        onDiagnostic: (d) => diagnostics.push(d.code),
      },
    );
    expect(entries.count).toBe(1);
    expect(layout.dimensions.height).toBe(500);
    expect(layout.area.height).toBeGreaterThan(0);
    expect(diagnostics).toContain('layout.note-capacity');
  });

  it('reports a subtract layer overflow once', () => {
    const { annotations, ...leaf } = crowded;
    const diagnostics: string[] = [];
    const layout = compileLayer({ layer: [leaf], annotations } as LayerSpec, {
      width: 200,
      height: 500,
      measureText: changingMetrics(),
      chromeLayout: 'subtract',
      onDiagnostic: (d) => diagnostics.push(d.code),
    });
    expect(layout.dimensions.height).toBe(500);
    expect(layout.area.height).toBeGreaterThan(0);
    expect(diagnostics.filter((code) => code === 'layout.note-capacity')).toHaveLength(1);
  });
});
