import type { ChartLayout, ChartSpec } from '@opendata-ai/openchart-core';
import { heuristicMeasure } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { energyMix } from '../../../../examples/src/data/energy-mix';
import { compileChart } from '../compile';

const sources = ['Oil', 'Coal', 'Gas', 'Renewables'];
const years = Array.from({ length: 8 }, (_, index) => String(2015 + index));

function stacked(names = sources, highlight?: string): ChartSpec {
  return {
    mark: 'area',
    data: years.flatMap((year) =>
      names.map((source, index) => ({ year, share: 10 + index * 5, source })),
    ),
    encoding: {
      x: { field: 'year', type: 'ordinal' },
      y: { field: 'share', type: 'quantitative', stack: 'zero' },
      color: { field: 'source', type: 'nominal', highlight },
    },
  };
}

const energy: ChartSpec = {
  ...stacked(),
  theme: {
    colors: {
      background: { light: '#ffffff', dark: '#09090b' },
      axis: { light: '#52525b', dark: '#a1a1aa' },
    },
    chrome: { eyebrow: { color: { light: '#0f766e', dark: '#5eead4' } } },
  },
  watermark: false,
  animation: 'fluid',
  responsive: { preserveEnd: true },
  data: [...energyMix.data],
  encoding: {
    x: { field: 'year', type: 'ordinal' },
    y: {
      field: 'energy',
      type: 'quantitative',
      stack: 'zero',
      axis: { title: 'Share of primary energy · %' },
    },
    color: { field: 'source', type: 'nominal' },
  },
  fields: { energy: { measure: 'primary-energy-share', unit: '%', representation: 'percent' } },
  chrome: {
    title: 'Fossil fuels still dominate the mix',
    subtitle: 'Global primary energy by source · 2015–2022',
    source: energyMix.source,
  },
};

function compile(spec: ChartSpec, width = 600, height = 400) {
  return compileChart(spec, { width, height, measureText: heuristicMeasure });
}

function legendNames(layout: ChartLayout) {
  return layout.legend.type === 'categorical'
    ? layout.legend.entries.map(({ label }) => label)
    : [];
}

function expectColumn(layout: ChartLayout, names: string[]) {
  expect(layout.endpointLabels?.entries.map(({ seriesKey }) => seriesKey).sort()).toEqual(
    [...names].sort(),
  );
  const { x, width } = layout.endpointLabels!.bounds;
  expect(x).toBeGreaterThanOrEqual(layout.area.x + layout.area.width);
  expect(x + width).toBeLessThanOrEqual(layout.dimensions.width);
}

describe('stacked area endpoint labels', () => {
  it('contains the highlighted Renewables label inside the #171 viewBox', () => {
    const layout = compile(stacked(sources, 'Renewables'));
    expectColumn(layout, ['Renewables']);
    expect(legendNames(layout)).toEqual([]);
  });

  it.each([720, 375])('contains the highlighted energy label at %ipx', (width) => {
    const layout = compile(
      {
        ...energy,
        encoding: {
          ...energy.encoding,
          color: { field: 'source', type: 'nominal', highlight: 'Renewables' },
        },
        ...(width < 400 ? { endpointLabels: true } : {}),
      },
      width,
      440,
    );
    expectColumn(layout, ['Renewables']);
  });

  it('uses direct labels for the plain energy chart and a legend at the compact breakpoint', () => {
    const names = ['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear'];
    const desktop = compile(energy, 720, 440);
    expectColumn(desktop, names);
    expect(legendNames(desktop)).toEqual([]);
    const mobile = compile(energy, 375, 440);
    expect(mobile.endpointLabels).toBeUndefined();
    expect(legendNames(mobile)).toEqual(names);
  });

  it.each([330, 360, 680])('does not reserve width for undrawn sources at %ipx', (width) => {
    const names = ['Oil', 'Coal', 'Gas', 'Renewables'];
    const longNames = [
      'VeryLongUnbrokenPetroleumName',
      'VeryLongUnbrokenCoalName',
      'Gas',
      'Renewables',
    ];
    for (const axisTick of [12, undefined, 14]) {
      const options = {
        width,
        height: 400,
        theme: axisTick ? { fonts: { sizes: { axisTick } } } : undefined,
        measureText: heuristicMeasure,
      };
      const endpointLabels = width < 400 ? true : undefined;
      const short = compileChart({ ...stacked(names, 'Renewables'), endpointLabels }, options);
      const long = compileChart({ ...stacked(longNames, 'Renewables'), endpointLabels }, options);
      expectColumn(long, ['Renewables']);
      expect(long.area).toEqual(short.area);
      expect(long.endpointLabels?.bounds).toEqual(short.endpointLabels?.bounds);
    }
  });

  it.each([
    'zero',
    'normalize',
    'center',
  ] as const)('labels %s bands by name at the midpoint of the last observed value', (stack) => {
    const spec = stacked();
    spec.encoding.y = { field: 'share', type: 'quantitative', stack };
    // Make the final x a shared gap, leave one earlier series unobserved, and
    // retain a real zero in the last surviving group for another series.
    spec.data = spec.data
      .filter(({ year, source }) => year !== '2021' || source !== 'Gas')
      .map((row) => ({
        ...row,
        share:
          row.year === '2022' ? null : row.source === 'Oil' && row.year === '2021' ? 0 : row.share,
      }));
    const layout = compile(spec);
    expectColumn(layout, sources);
    expect(legendNames(layout)).toEqual([]);
    expect(
      layout.endpointLabels?.entries.map(({ seriesKey, labelLines, value, date, source }) => [
        seriesKey,
        labelLines,
        value,
        date,
        source?.x,
        source?.datum.share,
      ]),
    ).toEqual([
      ['Oil', ['Oil'], '', undefined, '2021', 0],
      ['Coal', ['Coal'], '', undefined, '2021', 15],
      ['Gas', ['Gas'], '', undefined, '2020', 20],
      ['Renewables', ['Renewables'], '', undefined, '2021', 25],
    ]);
    for (const entry of layout.endpointLabels!.entries) {
      const area = layout.marks.find(
        (mark) => mark.type === 'area' && mark.seriesKey === entry.seriesKey,
      );
      const point =
        area?.type === 'area' &&
        area.dataPoints?.find(({ datum }) => datum.year === entry.source?.x);
      if (!point || point.yBottom === undefined) throw new Error('Missing observed band geometry');
      expect([entry.dataX, entry.dataY, entry.showLeader]).toEqual([
        point.x,
        (point.y + point.yBottom) / 2,
        true,
      ]);
    }
  });

  it.each([
    true,
    {},
    { maxSeries: 8 },
  ])('keeps the value with authored endpointLabels %j', (endpointLabels) => {
    const layout = compile({ ...stacked(sources, 'Renewables'), endpointLabels });
    expectColumn(layout, ['Renewables']);
    expect(
      layout.endpointLabels?.entries.map(({ labelLines, value }) => [labelLines, value]),
    ).toEqual([[['Renewables'], '25']]);
  });

  it.each([
    false,
    { show: false },
  ])('uses the legend with highlight and endpointLabels %j', (endpointLabels) => {
    const layout = compile({ ...stacked(sources, 'Renewables'), endpointLabels });
    expect(layout.endpointLabels).toBeUndefined();
    expect(legendNames(layout)).toEqual(sources);
  });

  it.each([120, 199])('keeps default labels off at a cramped height of %ipx', (height) => {
    const layout = compile(stacked(sources, 'Renewables'), 600, height);
    expect(layout.endpointLabels).toBeUndefined();
    expect(legendNames(layout)).toEqual([]);
  });

  it('keeps default labels off in sparkline display at a regular height', () => {
    const layout = compile({ ...stacked(sources, 'Renewables'), display: 'sparkline' });
    expect(layout.endpointLabels).toBeUndefined();
    expect(legendNames(layout)).toEqual([]);
  });

  it('uses the fixed right lane when it fits and the legend when it is too narrow', () => {
    const spec = stacked(sources, 'Renewables');
    const wide = compile({ ...spec, frame: { left: 80, right: 130 } });
    expect(wide.area.x + wide.area.width).toBe(470);
    expectColumn(wide, ['Renewables']);
    const narrow = compile({ ...spec, frame: { left: 80, right: 35 } });
    expect(narrow.area.x + narrow.area.width).toBe(565);
    expect(narrow.endpointLabels).toBeUndefined();
    expect(legendNames(narrow)).toEqual(sources);
  });

  it('uses the legend if the column takes too much of the figure width', () => {
    const names = ['VeryLongUnbrokenPetroleumName', 'Coal', 'Gas', 'Renewables'];
    const spec = stacked(names);
    const narrow = compile(spec, 450);
    expect(narrow.endpointLabels).toBeUndefined();
    expect(legendNames(narrow)).toEqual(names);
    expectColumn(compile(spec, 1050), names);
  });

  it.each([
    {
      constraint: 'width',
      names: ['Oil', 'Natural Gas', 'Coal', 'Renewable energy sources'],
      hiddenCount: 1,
      width: 450,
      height: 400,
    },
    {
      constraint: 'height',
      names: Array.from({ length: 8 }, (_, index) => `Region ${index + 1}\nRenewables`),
      hiddenCount: 3,
      width: 720,
      height: 300,
    },
  ])('keeps the $constraint-limited legend when a reader hides series', ({
    names,
    hiddenCount,
    width,
    height,
  }) => {
    const spec = { ...stacked(names), watermark: false };
    const hidden = names.slice(-hiddenCount);
    for (const hiddenSeries of [[], hidden, []]) {
      const layout = compile({ ...spec, hiddenSeries }, width, height);
      expect(layout.endpointLabels).toBeUndefined();
      expect(layout.legend.entries.map(({ label, active }) => [label, active])).toEqual(
        names.map((name) => [name, !hiddenSeries.includes(name)]),
      );
      expect(
        layout.marks.filter((mark) => mark.type === 'area').map((mark) => mark.seriesKey),
      ).toEqual(names.filter((name) => !hiddenSeries.includes(name)));
    }
  });

  it('keeps the direct-label column and omits hidden names when only one band is visible', () => {
    const spec = stacked(['Oil', 'Natural Gas', 'Coal', 'Renewable energy sources']);
    const visible = compile(spec, 680, 400);
    const hidden = compile(
      { ...spec, hiddenSeries: ['Natural Gas', 'Coal', 'Renewable energy sources'] },
      680,
      400,
    );
    expectColumn(visible, ['Oil', 'Natural Gas', 'Coal', 'Renewable energy sources']);
    expectColumn(hidden, ['Oil']);
    expect(hidden.area.x + hidden.area.width).toBeCloseTo(visible.area.x + visible.area.width);
    expect(legendNames(hidden)).toEqual([]);
  });

  describe('authored value labels under height pressure', () => {
    const names = ['Oil', 'Natural Gas', 'Coal', 'Renewables', 'Nuclear', 'Hydro'];
    const spec = { ...stacked(names), endpointLabels: true };

    it.each([260, 300, 340])('tries names alone before using the legend at %ipx', (height) => {
      const layout = compile(spec, 600, height);
      expectColumn(layout, names);
      expect(legendNames(layout)).toEqual([]);
      expect(
        layout.endpointLabels?.entries.map(({ labelLines, value, date }) => [
          labelLines,
          value,
          date,
        ]),
      ).toEqual(names.map((name) => [[name], '', undefined]));
    });

    it('resizes both columns and drops values and dates when authored labels are too tall', () => {
      const endpointLabels = { ends: 'both', anchor: 'boundary', valueField: 'reading' } as const;
      const data = spec.data
        .filter(
          ({ source, year }) => source !== 'Oil' || (year !== years[0] && year !== years.at(-1)),
        )
        .map((row) => ({ ...row, reading: 'Final verified reading from the petroleum survey' }));
      const layout = compile({ ...spec, data, endpointLabels }, 600, 300);
      expectColumn(layout, names);
      expect(legendNames(layout)).toEqual([]);
      const expected = [...names].sort().map((name) => [name, [name], '', undefined]);
      for (const entries of [layout.endpointLabels?.entries, layout.endpointLabels?.leading]) {
        const ordered = [...(entries ?? [])].sort((a, b) => a.seriesKey.localeCompare(b.seriesKey));
        expect(
          ordered.map(({ seriesKey, labelLines, value, date }) => [
            seriesKey,
            labelLines,
            value,
            date,
          ]),
        ).toEqual(expected);
      }
      const leading = layout.endpointLabels?.leadingBounds;
      expect(leading?.x).toBeGreaterThanOrEqual(0);
      const equalDates = compile(
        {
          ...spec,
          endpointLabels: { ...endpointLabels, content: 'label' },
        },
        600,
        300,
      );
      expect(layout.area).toEqual(equalDates.area);
    });

    it('keeps authored values when they fit and uses the legend when even names do not fit', () => {
      const roomy = compile(spec, 600, 440);
      expectColumn(roomy, names);
      expect(roomy.endpointLabels?.entries.map(({ value }) => value)).toEqual([
        '10',
        '15',
        '20',
        '25',
        '30',
        '35',
      ]);
      const short = compile(spec, 600, 230);
      expect(short.endpointLabels).toBeUndefined();
      expect(legendNames(short)).toEqual(names);
    });
  });

  it('falls back to the legend when the highlighted band is hidden', () => {
    const spec = stacked(sources, 'Renewables');
    const layout = compile({ ...spec, hiddenSeries: ['Renewables'] });
    expect(layout.endpointLabels).toBeUndefined();
    expect(legendNames(layout)).toEqual(sources);
  });

  it('measures the authored value from the plotted end of an ordinal stack', () => {
    const spec = stacked(['Coal', 'Oil'], 'Oil');
    const final = 'Final verified reading from the petroleum survey';
    spec.endpointLabels = { valueField: 'detail' };
    spec.data = [
      { year: '2015', source: 'Coal', share: 10 },
      { year: '2016', source: 'Coal', share: 11 },
      { year: '2016', source: 'Oil', share: 12, detail: final },
      { year: '2015', source: 'Oil', share: 13, detail: 'Initial' },
    ];
    const automatic = compile(spec);
    expectColumn(automatic, ['Oil']);
    expect(automatic.endpointLabels?.entries.map(({ value }) => value)).toEqual([final]);
    const fixed = compile({ ...spec, frame: { right: 110 } });
    expect(fixed.endpointLabels).toBeUndefined();
    expect(legendNames(fixed)).toEqual(['Coal', 'Oil']);
  });

  it('measures only endpoints plotted inside an authored categorical domain', () => {
    const spec = stacked(['Coal', 'Oil'], 'Oil');
    const final = 'Final verified reading from the petroleum survey';
    spec.endpointLabels = { valueField: 'detail' };
    spec.encoding.x = { field: 'year', type: 'ordinal', scale: { domain: ['2015', '2016'] } };
    spec.data = [
      ...spec.data,
      { year: '2016', source: 'Oil', share: 12, detail: final },
      { year: '2022', source: 'Oil', share: 13, detail: 'Later' },
    ];
    const layout = compile(spec);
    expectColumn(layout, ['Oil']);
    expect(layout.endpointLabels?.entries.map(({ source, value }) => [source?.x, value])).toEqual([
      ['2016', final],
    ]);
  });

  it('gives the legend the space when auto-thinning finds the final plot too narrow', () => {
    const spec = { ...stacked(sources, 'Renewables'), frame: { left: 340 } };
    const narrow = compile(spec, 500);
    expect(narrow.endpointLabels).toBeUndefined();
    // The legend starts at the 340px plot edge, so two rows of the 160px left
    // hold three names and the chip; Renewables used to be drawn past the frame.
    expect(legendNames(narrow)).toEqual(['Oil', 'Coal', 'Gas', '+1 more']);
    expect(narrow.legend.bounds.x + narrow.legend.bounds.width).toBeLessThanOrEqual(500);
    expectColumn(compile({ ...spec, responsive: false }, 500), ['Renewables']);
  });

  it('uses the legend even for opted-in names that would leave the viewBox', () => {
    const longName = 'ExtraordinarilyLongUnbrokenRenewableEnergySeries'.repeat(3);
    const spec = { ...stacked(['Oil', longName], longName), endpointLabels: true };
    const layout = compile(spec, 500);
    expect(layout.endpointLabels).toBeUndefined();
    expect(legendNames(layout)).toEqual(['Oil', longName]);
  });

  it('keeps the shared legend and no endpoint column in either facet panel', () => {
    const spec = stacked(sources, 'Renewables');
    spec.data = ['North', 'South'].flatMap((region) =>
      spec.data.map((row) => ({ ...row, region })),
    );
    spec.encoding.facet = { field: 'region', type: 'nominal', columns: 2 };
    const layout = compile(spec, 900, 450);
    expect(legendNames(layout)).toEqual(sources);
    expect(layout.endpointLabels).toBeUndefined();
    expect(layout.facet?.panels.map(({ key }) => key)).toEqual(['North', 'South']);
    for (const panel of layout.facet!.panels) {
      expect(panel).not.toHaveProperty('endpointLabels');
    }
  });

  it('fits the same eight bands when chrome can grow the figure in dark mode', () => {
    const names = sources.flatMap((source) => [`Global\n${source}`, `Domestic\n${source}`]);
    const spec = {
      ...stacked(names),
      watermark: false,
      chrome: { title: 'The primary energy mix', subtitle: 'Sources of energy over the years' },
      frame: { right: 150 },
      annotations: [
        { type: 'refline', y: 140, label: 'Planning target', labelPlacement: 'outside' },
      ],
    } satisfies ChartSpec;
    const options = { width: 720, height: 400, darkMode: true, measureText: heuristicMeasure };
    const grown = compileChart(spec, { ...options, chromeLayout: 'grow' });
    expectColumn(grown, names);
    expect(grown.dimensions.height).toBeGreaterThan(options.height);
    expect(grown.annotations[0].label!.x).toBeCloseTo(grown.area.x + grown.area.width);
    expect(grown.annotations[0].label!.connector).toBeUndefined();
    expect(grown.annotations[0].label!.background).toBeUndefined();
    const fixed = compileChart(spec, { ...options, chromeLayout: 'subtract' });
    expect(fixed.endpointLabels).toBeUndefined();
    expect(legendNames(fixed)).toEqual(names);
    expect(fixed.dimensions.height).toBe(options.height);
    expect(fixed.annotations[0].label!.x).toBeGreaterThan(fixed.area.x + fixed.area.width);
  });

  describe.each([
    { axisTick: 12, theme: { fonts: { sizes: { axisTick: 12 } } } },
    { axisTick: 13, theme: undefined },
    { axisTick: 14, theme: { fonts: { sizes: { axisTick: 14 } } } },
  ])('with axisTick $axisTick px', ({ axisTick, theme }) => {
    it.each([
      { count: 6, plotHeight: 300, fits: true },
      { count: 8, plotHeight: 300, fits: false },
      { count: 8, plotHeight: 440, fits: true },
    ])('fits $count wrapped names in a $plotHeight px plot only when they fit', ({
      count,
      plotHeight,
      fits,
    }) => {
      const names = Array.from({ length: count }, (_, index) => `Region ${index + 1}\nRenewables`);
      const spec = { ...stacked(names), watermark: false };
      spec.data = spec.data.map((row) => ({ ...row, share: row.source === names[0] ? 100 : 1 }));
      // Include the space used by the axes and figure padding in the budget.
      const height = (plotHeight === 300 ? 383 : 531) + 2 * (axisTick - 12);
      const layout = compileChart(spec, {
        width: 720,
        height,
        theme,
        measureText: heuristicMeasure,
      });
      if (!fits) {
        expect(layout.endpointLabels).toBeUndefined();
        expect(legendNames(layout)).toEqual(names);
        const legend = layout.legend;
        if (legend.type !== 'categorical' || !legend.entryPositions)
          throw new Error('Missing measured legend positions');
        for (const [index, position] of legend.entryPositions.entries()) {
          const { fontSize, fontWeight } = legend.labelStyle;
          const text = legend.entries[index].label.replaceAll('\n', ' ');
          const right = position.labelX + heuristicMeasure(text, fontSize, fontWeight).width;
          const next = legend.entryPositions[index + 1];
          expect(right).toBeLessThanOrEqual(
            next?.row === position.row ? next.x : layout.dimensions.width,
          );
        }
        return;
      }
      expectColumn(layout, names);
      expect(legendNames(layout)).toEqual([]);
      expect(layout.area.height).toBeCloseTo(plotHeight, 0);
      const { entries, labelStyle } = layout.endpointLabels!;
      const sorted = [...entries].sort((a, b) => a.labelY - b.labelY);
      expect(sorted.map(({ labelLines, value }) => [labelLines, value])).toEqual(
        sorted.map(({ seriesKey }) => [seriesKey.split('\n'), '']),
      );
      for (const [index, entry] of sorted.entries()) {
        const bottom =
          entry.labelY +
          entry.labelLines.length * labelStyle.fontSize * (labelStyle.lineHeight ?? 1);
        expect(entry.labelY).toBeGreaterThanOrEqual(layout.area.y);
        expect(bottom).toBeLessThanOrEqual(layout.area.y + layout.area.height);
        if (sorted[index + 1]) {
          expect(sorted[index + 1].labelY).toBeGreaterThanOrEqual(
            bottom + layout.theme.spacing.endpointEntryGap - 0.001,
          );
        }
      }
    });
  });
});
