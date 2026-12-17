import type {
  ChartLayout,
  ChartSpec,
  DesignDiagnostic,
  EndpointLabelEntry,
  EndpointLabelsLayout,
} from '@opendata-ai/openchart-core';
import { heuristicMeasure } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../compile';

// The #182 repro: four long education names whose ends sit close together.
const years = ['2022-01-01', '2023-01-01', '2024-01-01'];
const series: Record<string, number[]> = {
  'Less than a high school diploma': [5.5, 5.6, 6.2],
  'High school graduates, no college': [3.9, 3.9, 4.2],
  'Some college or associate degree': [3.1, 3.0, 3.4],
  "Bachelor's degree and higher": [2.0, 2.1, 2.3],
};
const names = Object.keys(series);

function education(overrides: Partial<ChartSpec> = {}, highlight?: string[]): ChartSpec {
  return {
    mark: 'line',
    data: Object.entries(series).flatMap(([education, values]) =>
      years.map((year, i) => ({ year, education, rate: values[i] })),
    ),
    encoding: {
      x: { field: 'year', type: 'temporal' },
      y: { field: 'rate', type: 'quantitative', scale: { domain: [0, 16] } },
      color: { field: 'education', type: 'nominal', highlight },
    },
    ...overrides,
  };
}

function compile(
  spec: ChartSpec,
  width: number,
  height: number,
  diagnostics: DesignDiagnostic[] = [],
): ChartLayout {
  return compileChart(spec, {
    width,
    height,
    measureText: heuristicMeasure,
    onDiagnostic: (item) => diagnostics.push(item),
  });
}

/** Vertical extent of an entry as drawn: name lines, then the value and date lines. */
function entryBox(column: EndpointLabelsLayout, entry: EndpointLabelEntry) {
  const label = column.labelStyle.fontSize * (column.labelStyle.lineHeight ?? 1.25);
  const value = column.valueStyle.fontSize * (column.valueStyle.lineHeight ?? 1.25);
  const height =
    entry.labelLines.length * label +
    (entry.value ? column.valueGap + value : 0) +
    (entry.date ? column.valueGap + value : 0);
  return { top: entry.labelY, bottom: entry.labelY + height };
}

function expectNoOverlap(layout: ChartLayout) {
  const column = layout.endpointLabels;
  if (!column) return;
  for (const entries of [column.entries, column.leading ?? []]) {
    const boxes = entries.map((entry) => entryBox(column, entry)).sort((a, b) => a.top - b.top);
    for (let i = 1; i < boxes.length; i++)
      expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom - 0.5);
    for (const box of boxes) {
      expect(box.top).toBeGreaterThanOrEqual(layout.area.y - 0.5);
      expect(box.bottom).toBeLessThanOrEqual(layout.area.y + layout.area.height + 0.5);
    }
  }
}

function columnNames(layout: ChartLayout) {
  return layout.endpointLabels?.entries.map(({ seriesKey }) => seriesKey) ?? [];
}

function legendNames(layout: ChartLayout) {
  return layout.legend.type === 'categorical'
    ? layout.legend.entries.map(({ label }) => label)
    : [];
}

describe('endpoint labels taller than the plot (#182)', () => {
  it('drops values so the issue repro fits at 640x300', () => {
    const layout = compile(education(), 640, 300);
    expectNoOverlap(layout);
    expect(columnNames(layout)).toEqual(names);
    expect(layout.endpointLabels?.entries.map(({ value }) => value)).toEqual(names.map(() => ''));
    expect(legendNames(layout)).toEqual([]);
  });

  it('falls back to the legend when even names overflow the plot', () => {
    const layout = compile(education(), 640, 240);
    expect(columnNames(layout)).toEqual([]);
    expect(legendNames(layout)).toEqual(names);
  });

  it('wraps long names and keeps every value when the plot is tall enough', () => {
    const layout = compile(education(), 720, 400);
    expectNoOverlap(layout);
    expect(columnNames(layout)).toEqual(names);
    // Each entry keeps its full name across the wrapped lines and its 2024 value.
    expect(
      layout.endpointLabels?.entries.map(({ seriesKey, labelLines, value }) => [
        seriesKey,
        labelLines.join(' '),
        value,
      ]),
    ).toEqual(names.map((name, index) => [name, name, ['6.2', '4.2', '3.4', '2.3'][index]]));
    expect(layout.endpointLabels?.entries.every(({ labelLines }) => labelLines.length >= 2)).toBe(
      true,
    );
  });

  it('keeps the column clear once a title and subtitle shrink the plot', () => {
    const chrome = { title: 'Unemployment by education', subtitle: 'Seasonally adjusted, %' };
    expectNoOverlap(compile(education({ chrome }), 720, 400));
    expectNoOverlap(compile(education({ chrome }), 640, 300));
  });

  describe.each([12, 14])('at axisTick %i', (axisTick) => {
    it.each([
      [330, 300],
      [360, 320],
      [680, 260],
      [680, 360],
      [680, 480],
    ])('keeps labels apart at %ix%i', (width, height) => {
      const theme = { fonts: { sizes: { axisTick } } };
      expectNoOverlap(compile(education({ theme }), width, height));
      expectNoOverlap(compile(education({ theme, endpointLabels: true }), width, height));
      expectNoOverlap(compile(education({ theme, legend: { show: false } }), width, height));
    });
  });

  describe('explicit endpointLabels', () => {
    it('demote to the legend when even names overflow the height', () => {
      const layout = compile(education({ endpointLabels: true }), 640, 240);
      expect(columnNames(layout)).toEqual([]);
      expect(legendNames(layout)).toEqual(names);
    });

    it('stay when they are only wide', () => {
      const endpointLabels = { width: 240 };
      const layout = compile(
        education({ endpointLabels, responsive: { autoThin: true } }),
        680,
        520,
      );
      expect(columnNames(layout)).toEqual(names);
      expect(legendNames(layout)).toEqual([]);
      expectNoOverlap(layout);
    });
  });

  describe('with a highlight', () => {
    const primary = 'Less than a high school diploma';

    it.each([
      false,
      true,
    ])('counts only the highlighted entry (highlightedOnly %s)', (highlightedOnly) => {
      const spec = education({ labels: { highlightedOnly } }, [primary]);
      const layout = compile(spec, 640, 300);
      expectNoOverlap(layout);
      const shown = layout.endpointLabels?.entries.filter(({ muted }) => !muted) ?? [];
      expect(shown.map(({ seriesKey, value }) => [seriesKey, value])).toEqual([[primary, '6.2']]);
      expect(legendNames(layout)).toEqual([]);
    });

    it('draws no column once the highlighted entries demote', () => {
      const layout = compile(education({}, names.slice(0, 3)), 640, 240);
      expect(layout.endpointLabels).toBeUndefined();
      expect(legendNames(layout)).toEqual(names);
    });
  });

  describe('without a legend', () => {
    it('uses the series summary band when labelSummary is on', () => {
      const spec = education({ legend: { show: false }, responsive: { labelSummary: true } });
      const layout = compile(spec, 640, 240);
      expect(columnNames(layout)).toEqual([]);
      expect(layout.chrome.seriesSummary?.map(({ key }) => key)).toEqual(names);
    });

    it('keeps the column and drops the last series first, reporting the drop', () => {
      const diagnostics: DesignDiagnostic[] = [];
      const layout = compile(education({ legend: { show: false } }), 640, 240, diagnostics);
      expectNoOverlap(layout);
      const shown = columnNames(layout);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.length).toBeLessThan(names.length);
      expect(shown).toEqual(names.slice(0, shown.length));
      expect(diagnostics.filter(({ code }) => code === 'endpoint-labels.dropped')).toEqual([
        expect.objectContaining({ path: '/endpointLabels', severity: 'warning' }),
      ]);
    });

    it('drops lower-priority bands of a stacked area instead of losing the column', () => {
      const diagnostics: DesignDiagnostic[] = [];
      const spec = education({ mark: 'area', legend: { show: false }, endpointLabels: true });
      spec.encoding.y = { field: 'rate', type: 'quantitative', stack: 'zero' };
      const layout = compile(spec, 640, 220, diagnostics);
      expectNoOverlap(layout);
      expect(columnNames(layout).length).toBeGreaterThan(0);
      expect(diagnostics.some(({ code }) => code === 'endpoint-labels.dropped')).toBe(true);
    });
  });
});
