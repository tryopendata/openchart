import type {
  ChartLayout,
  ChartSpec,
  EndpointLabelEntry,
  LayerSpec,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';

function lines(names = ['Germany', 'France', 'Italy']): ChartSpec {
  return {
    mark: 'line',
    data: names.flatMap((country, i) =>
      [2020, 2021, 2022].map((year, j) => ({
        country,
        year: String(year),
        value: [
          [10, 12, 14],
          [9, 10, 11],
          [5, 6, 7],
        ][i % 3][j],
      })),
    ),
    encoding: {
      x: { field: 'year', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      color: { field: 'country', type: 'nominal', highlight: [names[0]] },
    },
  };
}

function keys(entries: EndpointLabelEntry[]) {
  return entries.map((entry) => [entry.seriesKey, entry.muted ?? false]).sort();
}

function legendEntries(layout: ChartLayout) {
  return layout.legend && 'entries' in layout.legend ? layout.legend.entries : [];
}

describe('muted endpoint names', () => {
  it.each([false, true])('names muted series in theme axis ink, darkMode %s', (darkMode) => {
    const layout = compileChart(lines(), { width: 680, height: 300, darkMode });
    expect(keys(layout.endpointLabels!.entries)).toEqual([
      ['France', true],
      ['Germany', false],
      ['Italy', true],
    ]);
    expect(layout.endpointLabels!.mutedTextColor).toBe(darkMode ? '#a1a1aa' : '#71717a');
    expect(layout.endpointLabels!.entries).toHaveLength(3);
    for (const entry of layout.endpointLabels!.entries) {
      expect(entry.color).toBe(
        entry.muted ? layout.theme.colors.muted : layout.theme.colors.categorical[0],
      );
    }
    expect(legendEntries(layout)).toEqual([]);
  });

  it('opts out without moving highlighted names or changing legend visibility', () => {
    const spec = lines();
    const warnings: string[] = [];
    const all = compileChart(spec, { width: 680, height: 300 });
    const only = compileChart(
      { ...spec, labels: { highlightedOnly: true } },
      { width: 680, height: 300, onWarn: (message) => warnings.push(message) },
    );
    expect(keys(only.endpointLabels!.entries)).toEqual([['Germany', false]]);
    expect(only.endpointLabels!.entries[0].labelY).toBe(
      all.endpointLabels!.entries.find((e) => e.seriesKey === 'Germany')!.labelY,
    );
    expect(legendEntries(only)).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('retains the series cap and compact suppression', () => {
    const layout = compileChart(lines(Array.from({ length: 10 }, (_, i) => `S${i}`)), {
      width: 680,
      height: 300,
    });
    expect(legendEntries(layout)).toHaveLength(10);
    expect(keys(layout.endpointLabels!.entries)).toEqual([['S0', false]]);
    expect(
      compileChart(lines(), { width: 360, height: 300 }).endpointLabels?.entries ?? [],
    ).toEqual([]);
  });

  it('drops a crowded muted leading name before moving a highlighted name', () => {
    const layout = compileChart(
      { ...lines(), endpointLabels: { ends: 'both' } },
      { width: 680, height: 300 },
    );
    expect(keys(layout.endpointLabels!.leading!)).toEqual([
      ['France', true],
      ['Germany', false],
    ]);
    expect(keys(layout.endpointLabels!.entries)).toEqual([
      ['France', true],
      ['Germany', false],
      ['Italy', true],
    ]);
    const roomy = compileChart(
      { ...lines(), endpointLabels: { ends: 'both' } },
      { width: 680, height: 500 },
    );
    expect(keys(roomy.endpointLabels!.leading!)).toEqual(keys(roomy.endpointLabels!.entries));
  });

  it.each([330, 360, 680])('reserves measured width for long muted names at %ipx', (width) => {
    for (const axisTick of [12, 14]) {
      const spec = {
        ...lines(['Germany', 'United Kingdom of Great Britain', 'Italy']),
        endpointLabels: true,
      };
      const options = { width, height: 400, theme: { fonts: { sizes: { axisTick } } } };
      const all = compileChart(spec, options);
      const only = compileChart({ ...spec, labels: { highlightedOnly: true } }, options);
      expect(all.endpointLabels!.bounds.width).toBeGreaterThan(only.endpointLabels!.bounds.width);
      expect(all.area.width).toBeLessThan(only.area.width);
      expect(all.endpointLabels!.bounds.x).toBeGreaterThanOrEqual(all.area.x + all.area.width);
    }
  });

  describe.each([330, 360, 680])('clipped endpoint width at %ipx', (width) => {
    it.each([12, 14])('excludes an undrawn muted name at axisTick %i', (axisTick) => {
      const spec = lines(['Obesity', 'Diabetes']);
      spec.data = spec.data.map((row) => ({
        ...row,
        value: row.country === 'Obesity' ? 34 : 12,
      }));
      spec.encoding.y!.scale = { domain: [30, 36], clip: true, nice: false };
      spec.endpointLabels = true;
      const options = { width, height: 400, theme: { fonts: { sizes: { axisTick } } } };
      const clipped = compileChart(spec, options);
      const only = compileChart({ ...spec, labels: { highlightedOnly: true } }, options);

      expect(keys(clipped.endpointLabels!.entries)).toEqual([['Obesity', false]]);
      expect(clipped.area.width).toBe(only.area.width);
      expect(clipped.endpointLabels!.bounds.width).toBe(only.endpointLabels!.bounds.width);

      for (const nearMiss of [
        {
          ...spec,
          encoding: {
            ...spec.encoding,
            y: { ...spec.encoding.y!, scale: { domain: [30, 36], nice: false } },
          },
        },
        {
          ...spec,
          data: spec.data.map((row) => ({
            ...row,
            value: row.country === 'Diabetes' ? 31 : row.value,
          })),
        },
      ]) {
        const drawn = compileChart(nearMiss, options);
        expect(keys(drawn.endpointLabels!.entries)).toEqual([
          ['Diabetes', true],
          ['Obesity', false],
        ]);
        expect(drawn.area.width).toBeLessThan(clipped.area.width);
        expect(drawn.endpointLabels!.bounds.width).toBeGreaterThan(
          clipped.endpointLabels!.bounds.width,
        );
      }
    });
  });

  it('merges layers without moving any non-muted name', () => {
    const first = lines(['A', 'B']);
    first.data = first.data.map((row) => ({ ...row, value: row.country === 'B' ? 3 : row.value }));
    first.encoding.y!.scale = { domain: [0, 20], nice: false };
    const second = lines(['C', 'D']);
    second.encoding.color = { field: 'country', type: 'nominal' };
    second.data = second.data.map((row) => ({ ...row, value: row.country === 'C' ? 40 : 20 }));
    second.encoding.y!.scale = { domain: [0, 40], nice: false };
    const spec: LayerSpec = { layer: [first, second], resolve: { scale: { y: 'independent' } } };
    const all = compileLayer(spec, { width: 680, height: 300 });
    const only = compileLayer(
      { ...spec, layer: [{ ...first, labels: { highlightedOnly: true } }, second] },
      { width: 680, height: 300 },
    );
    expect(keys(all.endpointLabels!.entries)).toEqual([
      ['A', false],
      ['B', true],
      ['C', false],
      ['D', false],
    ]);
    expect(only.endpointLabels!.entries).toHaveLength(3);
    for (const entry of only.endpointLabels!.entries) {
      expect(all.endpointLabels!.entries.find((e) => e.seriesKey === entry.seriesKey)!.labelY).toBe(
        entry.labelY,
      );
    }
  });

  it('keeps interior and endpoint names highlighted-only on stacked areas', () => {
    const layout = compileChart(
      {
        ...lines(),
        mark: 'area',
        endpointLabels: { placement: 'interior' },
      },
      { width: 680, height: 500 },
    );
    expect(layout.endpointLabels!.interior?.map((entry) => entry.seriesKey)).toEqual(['Germany']);
    expect(keys(layout.endpointLabels!.entries)).toEqual([['Germany', false]]);
  });
});
