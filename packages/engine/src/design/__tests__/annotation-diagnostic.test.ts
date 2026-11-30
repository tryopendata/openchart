import type { Annotation, ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, diagnoseChart } from '../../index';

const base: ChartSpec = {
  mark: 'bar',
  data: [
    { category: 'A', value: 10 },
    { category: 'B', value: 20 },
  ],
  encoding: {
    x: { field: 'category', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
};
const placed: Annotation = { type: 'text', x: 'A', y: 10, text: 'Here' };

describe('unplaced annotation diagnostics', () => {
  it.each([
    { type: 'text', x: 'Atlantis', y: 20, text: 'Peak' },
    { type: 'range', x1: 'A', x2: 'Atlantis', label: 'Peak' },
    { type: 'refline', x: 'Atlantis', label: 'Peak' },
  ] satisfies Annotation[])('reports source indices and text for $type', (note) => {
    const spec = { ...base, annotations: [placed, note] };
    const layout = compileChart(spec, { width: 680, height: 400 });
    expect(layout.annotations.map((a) => a.specIndex)).toEqual([0]);
    expect(layout.unplacedAnnotations).toEqual([1]);
    expect(diagnoseChart(spec, layout).filter((d) => d.code === 'annotations.unplaced')).toEqual([
      {
        code: 'annotations.unplaced',
        path: '/annotations/1',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: layout.dimensions,
        message: 'Annotation 2 ("Peak") is not drawn: its position is not on the chart\'s axes.',
      },
    ]);
  });

  it.each(['', 'x'.repeat(41)])('omits empty quotes and truncates long text (%s)', (text) => {
    const spec = {
      ...base,
      annotations: [placed, { type: 'text', x: 'Atlantis', y: 20, text } satisfies Annotation],
    };
    const layout = compileChart(spec, { width: 680, height: 400 });
    const quote = text ? ` ("${'x'.repeat(40)}…")` : '';
    expect(
      diagnoseChart(spec, layout).find((d) => d.code === 'annotations.unplaced')?.message,
    ).toBe(`Annotation 2${quote} is not drawn: its position is not on the chart's axes.`);
  });

  it('reports invalid temporal anchors but permits linear extrapolation', () => {
    const spec: ChartSpec = {
      ...base,
      mark: 'line',
      encoding: {
        x: { field: 'category', type: 'temporal' },
        y: base.encoding.y,
      },
      data: [{ category: '2024-01-01', value: 10 }],
      annotations: [
        { type: 'text', x: 'invalid', y: 10, text: 'Missing' },
        { type: 'text', x: '2024-01-01', y: 999, text: 'Beyond' },
      ],
    };
    expect(compileChart(spec, { width: 680, height: 400 }).unplacedAnnotations).toEqual([0]);
  });

  it('compact skips and footnote demotion do not report unplaced notes', () => {
    const spec = { ...base, annotations: [placed, { ...placed, text: 'Second' }] };
    const thin = compileChart(spec, { width: 330, height: 400 });
    expect(thin.chrome.footnotes?.length).toBeGreaterThan(0);
    expect(thin.unplacedAnnotations).toEqual([]);
    expect(
      compileChart({ ...spec, responsive: { autoThin: false } }, { width: 330, height: 400 })
        .unplacedAnnotations,
    ).toEqual([]);
  });

  it('facets report an index only when every panel drops it', () => {
    const spec: ChartSpec = {
      ...base,
      data: [
        { category: 'A', value: 10, panel: 'One' },
        { category: 'B', value: 20, panel: 'Two' },
      ],
      encoding: { ...base.encoding, column: { field: 'panel', type: 'nominal' } },
      annotations: [placed, { ...placed, x: 'Atlantis' }],
    };
    expect(compileChart(spec, { width: 680, height: 400 }).unplacedAnnotations).toEqual([1]);
  });
});
