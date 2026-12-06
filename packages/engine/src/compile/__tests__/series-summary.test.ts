import type { ChartLayout, ChartSpec, LineMark } from '@opendata-ai/openchart-core';
import { wrapText } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { compileChartInternal } from '../chart';

function energySpec(seriesCount = 5, tight = false): ChartSpec {
  const sources = ['Coal', 'Oil', 'Gas', 'Nuclear'];
  while (sources.length < seriesCount - 1) sources.push(`Other ${sources.length}`);
  const series = [...sources.slice(0, seriesCount - 1), 'Renewables'];
  return {
    mark: 'line',
    data: series.flatMap((source, s) =>
      Array.from({ length: 10 }, (_, i) => ({
        year: String(2015 + i),
        source,
        share: source === 'Renewables' ? 10 + i * 0.5 : ([29, 33, 22, 4.4][s] ?? 18) - i * 0.2,
      })),
    ),
    chrome: {
      title: tight
        ? 'Renewables grew to 14.8%\nof the world’s energy\nas other sources declined'
        : 'Renewables grew from 10% to 14.8% of the world’s energy',
      source: 'Our World in Data',
    },
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: { field: 'share', type: 'quantitative' },
      color: { field: 'source', type: 'nominal', highlight: ['Renewables'] },
    },
    ...(tight ? { legend: { position: 'top' } } : {}),
    responsive: { labelSummary: true },
    chromeLayout: 'subtract',
  };
}

function expectFittedSummary(layout: ChartLayout) {
  const lines = (layout.chrome.seriesSummary ?? []).flatMap((entry) => entry.lines);
  expect(lines.length).toBeGreaterThan(0);
  expect(layout.chrome.noteBandHeight).toBeCloseTo(
    lines.length * layout.theme.fonts.sizes.small * 1.3 + 4,
  );
}

describe('series-summary reserve', () => {
  it.each([false, true])('fits the issue #176 summary into its drawn rows (tight: %s)', (tight) => {
    const spec = energySpec(5, tight);
    const options = { width: 335, height: 416 };
    const layout = compileChart(spec, options);
    const only = compileChart({ ...spec, labels: { highlightedOnly: true } }, options);
    expect(layout.chrome.seriesSummary).toEqual([
      {
        key: 'Renewables',
        text: 'Renewables · 14.50',
        lines: ['Renewables · 14.50'],
        color: layout.marks.find(
          (mark): mark is LineMark => mark.type === 'line' && mark.seriesKey === 'Renewables',
        )?.stroke,
      },
    ]);
    expectFittedSummary(layout);
    expect(layout.area).toEqual(only.area);
    expect(layout.chrome.source).toEqual(only.chrome.source);
    expect(layout.chrome.noteBandHeight).toBe(only.chrome.noteBandHeight);
    expect(only.chrome.seriesSummary).toEqual([
      {
        key: 'Renewables',
        text: 'Renewables · 14.5',
        lines: ['Renewables · 14.5'],
        color: only.marks.find(
          (mark): mark is LineMark => mark.type === 'line' && mark.seriesKey === 'Renewables',
        )?.stroke,
      },
    ]);

    const unhighlighted = compileChart(
      { ...spec, encoding: { ...spec.encoding, color: { field: 'source', type: 'nominal' } } },
      options,
    );
    expect(unhighlighted.chrome.seriesSummary?.map((entry) => entry.text)).toEqual([
      'Coal · 27.20',
      'Oil · 31.20',
      'Gas · 20.20',
      'Nuclear · 2.60',
      'Renewables · 14.50',
    ]);
    expectFittedSummary(unhighlighted);
    expect(layout.area.height - unhighlighted.area.height).toBeCloseTo(
      4 * layout.theme.fonts.sizes.small * 1.3,
    );
    expect(layout.chrome.source).toEqual(unhighlighted.chrome.source);
    if (tight) {
      const title = layout.chrome.title!;
      expect(
        wrapText(title.text, title.style.fontSize, title.style.fontWeight, title.maxWidth),
      ).toEqual(['Renewables grew to 14.8%', 'of the world’s energy', 'as other sources declined']);
      expect(
        layout.legend &&
          'entryPositions' in layout.legend &&
          layout.legend.entryPositions?.map((entry) => entry.row),
      ).toEqual([0, 0, 0, 0, 1]);
    }
  });

  it('omits the summary and note band when all series are muted', () => {
    const spec = energySpec();
    const options = { width: 335, height: 416 };
    const highlighted = compileChart(spec, options);
    spec.encoding.color = { field: 'source', type: 'nominal', highlight: ['Wind'] };
    const layout = compileChart(spec, options);

    expect(layout.chrome.seriesSummary ?? []).toEqual([]);
    expect(layout.chrome.noteBandHeight ?? 0).toBe(0);
    expect(layout.area.height).toBeGreaterThan(highlighted.area.height);
    expect(layout.chrome.source).toEqual(highlighted.chrome.source);
  });

  it('lists every highlighted series in data order and fits its summary band', () => {
    const spec = energySpec();
    spec.encoding.color = { field: 'source', type: 'nominal', highlight: ['Renewables', 'Oil'] };
    const layout = compileChart(spec, { width: 335, height: 416 });

    expect(layout.chrome.seriesSummary).toEqual([
      {
        key: 'Oil',
        text: 'Oil · 31.20',
        lines: ['Oil · 31.20'],
        color: layout.marks.find(
          (mark): mark is LineMark => mark.type === 'line' && mark.seriesKey === 'Oil',
        )?.stroke,
      },
      {
        key: 'Renewables',
        text: 'Renewables · 14.50',
        lines: ['Renewables · 14.50'],
        color: layout.marks.find(
          (mark): mark is LineMark => mark.type === 'line' && mark.seriesKey === 'Renewables',
        )?.stroke,
      },
    ]);
    expectFittedSummary(layout);
  });

  describe.each([335, 360, 680])('at %ipx', (width) => {
    describe.each(width === 680 ? [2, 5, 8] : [2, 5, 8, 9])('%i series', (seriesCount) => {
      it.each([12, 14])('fits selected series at axisTick %i', (axisTick) => {
        const spec = energySpec(seriesCount);
        // At desktop widths a fixed endpoint lane selects the summary fallback.
        if (width === 680) spec.frame = { right: 0 };
        spec.encoding.y = { ...spec.encoding.y!, format: '.2f' };
        const options = { width, height: 416, theme: { fonts: { sizes: { axisTick } } } };
        const layout = compileChart(spec, options);
        const only = compileChart({ ...spec, labels: { highlightedOnly: true } }, options);
        expect(layout.chrome.seriesSummary).toEqual([
          {
            key: 'Renewables',
            text: 'Renewables · 14.50',
            lines: ['Renewables · 14.50'],
            color: layout.marks.find(
              (mark): mark is LineMark => mark.type === 'line' && mark.seriesKey === 'Renewables',
            )?.stroke,
          },
        ]);
        expectFittedSummary(layout);
        expect(layout.area).toEqual(only.area);
        expect(layout.chrome).toEqual(only.chrome);
      });
    });
  });

  it('reserves the demoted fallback when measured axes crowd an otherwise fitting column', () => {
    const spec = energySpec();
    spec.frame = { right: 150 };
    spec.encoding.y = { ...spec.encoding.y!, axis: { tickPosition: 'gutter' } };
    const layout = compileChart(spec, {
      width: 680,
      height: 416,
      measureText: (text, size) => ({
        width: size === 12 && /^\d/.test(text) ? 450 : text.length * 7,
        height: size,
      }),
    });
    expect(layout.endpointLabels?.entries ?? []).toEqual([]);
    expect(layout.chrome.seriesSummary?.map((entry) => entry.text)).toEqual(['Renewables · 14.50']);
    expectFittedSummary(layout);
  });

  it('keeps a frozen plot and its fitted reserve on recompilation', () => {
    const spec = energySpec();
    const options = { width: 335, height: 416 };
    const initial = compileChart(spec, options);
    const frozen = compileChartInternal(spec, {
      ...options,
      frozenBudget: { chartArea: initial.area, noteReserve: initial.chrome.noteBandHeight },
    });
    expectFittedSummary(initial);
    expect(frozen.area).toEqual(initial.area);
    expect(frozen.chrome).toEqual(initial.chrome);
    expect(frozen.marks).toEqual(initial.marks);
  });
});
