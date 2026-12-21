import type {
  ChartInput,
  ChartSpec,
  CompileOptions,
  DataRow,
  DesignDiagnostic,
  Mark,
  RectMark,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { applySpecPatch } from '../../design/patch';
import { compileChartPlayback } from '../chart-playback';
import { warnFrozenValueSort } from '../chart-warnings';
import { bubbleRows, bubbleSpec, compileOptions, staticSpec } from './chart-fixtures';

const WCAG_WARNING = /controls disabled.*WCAG 2\.2\.2/;
const SPACING_WARNING = /spaced evenly/;

function compileCollecting(spec: ChartSpec): { warnings: string[]; sent: string[] } {
  const sent: string[] = [];
  const { warnings } = compileChartPlayback(spec, {
    ...compileOptions,
    onWarn: (message) => sent.push(message),
  });
  return { warnings, sent };
}

function compileWith(playback: object): { warnings: string[]; sent: string[] } {
  return compileCollecting(bubbleSpec(bubbleRows(), { playback }));
}

describe('controls: false with autoplay', () => {
  it('warns that viewers cannot pause, in the result and through onWarn', () => {
    const { warnings, sent } = compileWith({ controls: false });
    const warning = warnings.find((message) => WCAG_WARNING.test(message));
    expect(warning).toBeDefined();
    expect(sent).toContain(warning);
  });

  it('stays quiet when autoplay is off or the controls are shown', () => {
    for (const playback of [{ controls: false, autoplay: false }, { autoplay: true }]) {
      expect(compileWith(playback).warnings.some((message) => WCAG_WARNING.test(message))).toBe(
        false,
      );
    }
  });
});

describe('authored rows that leave nothing to draw', () => {
  const cases: Array<[string, ChartSpec]> = [
    [
      'a filter drops every row',
      {
        ...bubbleSpec(),
        transform: [{ filter: { field: 'gdp', gte: 1e12 } }],
      } as ChartSpec,
    ],
    ['x is null everywhere', bubbleSpec(bubbleRows().map((row) => ({ ...row, gdp: null })))],
    [
      'every x value is <= 0 on a log axis',
      bubbleSpec(bubbleRows().map((row, index) => ({ ...row, gdp: -index }))),
    ],
  ];

  it.each(cases)('renders the empty static chart with a warning when %s', (_name, spec) => {
    const warnings: string[] = [];
    const layout = compileChart(spec, {
      ...compileOptions,
      onWarn: (message) => warnings.push(message),
    });
    expect(layout.marks).toEqual([]);
    expect(warnings.some((message) => /at least two periods/.test(message))).toBe(true);
  });
});

describe('bars', () => {
  it('follows unkeyed bars by color and category, one rect per key at each period', () => {
    const values: Record<string, number[]> = {
      'Men|Under 20': [10, 30],
      'Men|20 and over': [40, 20],
      'Women|Under 20': [15, 25],
      'Women|20 and over': [35, 45],
    };
    const rows: DataRow[] = Object.entries(values).flatMap(([key, byYear]) => {
      const [sex, age] = key.split('|');
      return byYear.map((count, index) => ({ sex, age, year: 2000 + index, count }));
    });
    const spec = {
      mark: 'bar',
      data: rows,
      encoding: {
        x: { field: 'count', type: 'quantitative' },
        y: { field: 'age', type: 'nominal' },
        color: { field: 'sex', type: 'nominal' },
        time: { field: 'year', type: 'temporal' },
      },
    } as ChartSpec;
    const playback = compileChartPlayback(spec, compileOptions);
    const x = playback.frame.scales.x?.scale as (value: number) => number;
    for (const period of [0, 1]) {
      const frame = playback.marksAt(period);
      expect(frame.map(({ key }) => key).sort()).toEqual(Object.keys(values).sort());
      for (const { key, mark } of frame) {
        expect(mark.type).toBe('rect');
        expect((mark as RectMark).width).toBeCloseTo(x(values[key][period]) - x(0), 6);
      }
    }
  });
});

describe('carried numeric fields', () => {
  it('samples inferred tooltip numbers at each period alongside categorical labels', () => {
    const spec = {
      mark: 'point',
      data: [
        { key: 'A', year: 2000, x: 1, y: 2, population: 10, city: 'Paris' },
        { key: 'A', year: 2001, x: 2, y: 3, population: 20, city: 'Paris' },
      ],
      encoding: {
        x: { field: 'x', type: 'quantitative' },
        y: { field: 'y', type: 'quantitative' },
        key: { field: 'key', type: 'nominal' },
        time: { field: 'year', type: 'temporal' },
        tooltip: [{ field: 'city' }, { field: 'population' }],
      },
    } satisfies ChartInput;
    const playback = compileChartPlayback(spec, compileOptions);
    expect([0, 1].map((t) => playback.observedAt('A', t))).toEqual([
      {
        periodLabel: '2000',
        filled: false,
        values: { x: '1', y: '2', city: 'Paris', population: '10' },
      },
      {
        periodLabel: '2001',
        filled: false,
        values: { x: '2', y: '3', city: 'Paris', population: '20' },
      },
    ]);
  });

  it('warns for each authored tooltip reading the same non-finite field on each compile', () => {
    const spec = bubbleSpec(
      bubbleRows().map((row, i) => ({ ...row, deprecatedGdp: i === 0 ? Infinity : 20 })),
    );
    const tooltip = [
      { field: 'deprecatedGdp', type: 'quantitative', title: 'GDP' },
      { field: 'deprecatedGdp', type: 'quantitative', title: 'GDP (USD)' },
    ] satisfies NonNullable<ChartSpec['encoding']['tooltip']>;
    const input = { ...spec, encoding: { ...spec.encoding, tooltip } } as ChartSpec;
    const sent: string[] = [];
    const options = { ...compileOptions, onWarn: (message: string) => sent.push(message) };
    const warning = "Dropped 1 non-finite values from 'deprecatedGdp'.";
    const first = compileChartPlayback(input, options);
    const second = compileChartPlayback(input, options);
    expect([first.warnings, second.warnings, sent]).toEqual([
      [warning, warning],
      [warning, warning],
      [warning, warning, warning, warning],
    ]);
  });

  it("reports a tooltip number at the period's own value, frozen-formatted", () => {
    const rows = bubbleRows().map((row) => ({
      ...row,
      year: Number(row.year) - 40,
      population: 1_000_000 * (Number(row.year) - 1990) + String(row.country).length,
    }));
    const spec = bubbleSpec(rows);
    const encoding = {
      ...spec.encoding,
      tooltip: [{ field: 'population', type: 'quantitative' as const }],
    };
    const playback = compileChartPlayback({ ...spec, encoding } as ChartSpec, compileOptions);
    const avalon1960 = rows.find((row) => row.country === 'Avalon' && row.year === 1960);
    expect(playback.observedAt('Avalon', 0)?.values.population).toBe(
      playback.frame.formatters.population(Number(avalon1960?.population)),
    );
  });
});

describe('spec sugar warnings', () => {
  it('keeps separate channels and highlights but emits each once across the envelope', () => {
    const spec = {
      mark: 'point',
      data: bubbleRows().map((row, i) => ({ ...row, deprecatedGdp: i === 0 ? 0 : row.gdp })),
      encoding: {
        x: { field: 'deprecatedGdp', type: 'quantitative', scale: { type: 'log' } },
        y: { field: 'deprecatedGdp', type: 'quantitative', scale: { type: 'log' } },
        color: { field: 'region', type: 'nominal', highlight: ['A', 'B'] },
        key: { field: 'country', type: 'nominal' },
        time: { field: 'year', type: 'temporal' },
      },
    } satisfies ChartSpec;
    const sent: string[] = [];
    const options = { ...compileOptions, onWarn: (message: string) => sent.push(message) };
    const expected = [
      '[openchart] encoding.color.highlight value "A" does not match any value in the "region" data column',
      '[openchart] encoding.color.highlight value "B" does not match any value in the "region" data column',
      "1 values <= 0 in 'deprecatedGdp' can't sit on a log scale, so playback treats them as missing.",
      "1 values <= 0 in 'deprecatedGdp' can't sit on a log scale, so playback treats them as missing.",
    ];
    expect(compileChartPlayback(spec, options).warnings).toEqual(expected);
    compileChart(spec, options);
    expect(sent).toEqual([...expected, ...expected]);
  });

  it('sends a sugar warning once', () => {
    const spec = { ...bubbleSpec(), $schema: 'https://vega.github.io/schema/vega-lite/v5.json' };
    const { sent } = compileCollecting(spec as ChartSpec);
    expect(sent.filter((message) => message.includes('$schema'))).toHaveLength(1);
  });
});

describe('irregular spacing', () => {
  function spacingWarnings(years: number[]): string[] {
    const rows = years.map((year, index) => ({
      country: 'Avalon',
      region: 'North',
      year,
      gdp: 100 * (index + 1),
      life: 50 + index,
      pop: 1000,
    }));
    return compileCollecting(bubbleSpec(rows)).warnings.filter((message) =>
      SPACING_WARNING.test(message),
    );
  }

  it('reads epoch-millisecond periods as dates, so monthly data is regular', () => {
    expect(spacingWarnings([0, 1, 2, 3].map((month) => Date.UTC(2020, month, 1)))).toEqual([]);
  });

  it('still names the range for uneven years', () => {
    expect(spacingWarnings([1960, 1970, 1980, 1985])).toEqual([
      'Periods are spaced evenly in playback, but the gaps between them range from 5 to 10 years.',
    ]);
  });
});

describe('hidden series', () => {
  it('keeps every key and the frozen scales, and marks the legend entry hidden', () => {
    const visible = compileChartPlayback(bubbleSpec(), compileOptions);
    const hidden = compileChartPlayback(
      bubbleSpec(bubbleRows(), { hiddenSeries: ['South'] }),
      compileOptions,
    );
    for (const channel of ['x', 'y', 'color'] as const) {
      expect(hidden.frame.scales[channel]?.scale.domain()).toEqual(
        visible.frame.scales[channel]?.scale.domain(),
      );
    }
    expect(hidden.keys).toEqual(visible.keys);
    expect(hidden.marksAt(1)).toHaveLength(visible.marksAt(1).length);
    const entries =
      'entries' in hidden.frame.layout.legend ? hidden.frame.layout.legend.entries : [];
    expect(entries.map(({ label, active }) => [label, active !== false])).toEqual([
      ['North', true],
      ['South', false],
    ]);
  });
});

describe('bars sorted by value', () => {
  const FROZEN_SORT_WARNING = /keep one category order.*type: 'race'/;
  const rows: DataRow[] = [2000, 2001].flatMap((year, period) =>
    ['North', 'South', 'East'].map((region, index) => ({
      region,
      year,
      sales: (index + 1) * 10 * (period === 0 ? 1 : 4 - 2 * index),
    })),
  );

  function barSpec(sort: unknown, orient: 'horizontal' | 'vertical' = 'horizontal'): ChartSpec {
    const category = { field: 'region', type: 'nominal', sort };
    const value = { field: 'sales', type: 'quantitative' };
    return {
      mark: 'bar',
      data: rows,
      encoding: {
        ...(orient === 'horizontal' ? { y: category, x: value } : { x: category, y: value }),
        time: { field: 'year', type: 'temporal' },
      },
    } as ChartSpec;
  }

  function sortWarnings(spec: ChartSpec): string[] {
    const sent: string[] = [];
    warnFrozenValueSort(spec, (message) => sent.push(message));
    return sent;
  }

  it.each<[string, ChartSpec]>([
    ["'-x' on horizontal bars", barSpec('-x')],
    ["'y' on vertical columns", barSpec('y', 'vertical')],
    ['a field sort', barSpec({ field: 'sales', order: 'descending' })],
  ])('warns that %s holds still and points at the race chart', (_name, spec) => {
    const [warning, ...rest] = sortWarnings(spec);
    expect(rest).toEqual([]);
    expect(warning).toMatch(FROZEN_SORT_WARNING);
  });

  it('stays quiet for category sorts and for points', () => {
    for (const sort of [undefined, 'ascending', 'descending', null, ['South', 'North']]) {
      expect(sortWarnings(barSpec(sort))).toEqual([]);
    }
    expect(sortWarnings({ ...barSpec('-x'), mark: 'point' } as ChartSpec)).toEqual([]);
  });

  // Read from the authored spec: sugar turns the sort into a fixed domain before playback.
  it('reaches the result and onWarn when the bar chart compiles', () => {
    const { warnings, sent } = compileCollecting(barSpec('-x'));
    expect(warnings.filter((message) => FROZEN_SORT_WARNING.test(message))).toHaveLength(1);
    expect(sent.filter((message) => FROZEN_SORT_WARNING.test(message))).toHaveLength(1);
  });
});

describe('observation keys across periods', () => {
  const COUNTRIES = ['Avalon', 'Borea', 'Cydonia', 'Dorne'];
  const viewport = { width: 640, height: 420 };
  const invalidKey: DesignDiagnostic = {
    code: 'identity.invalid-key',
    path: '/encoding/key',
    message:
      'Observation keys must be present and unique. Ambiguous selections cannot persist across revisions.',
    origin: 'author',
    status: 'failed',
    severity: 'error',
    viewport,
  };
  const contrast: DesignDiagnostic = {
    code: 'contrast.unknown-background',
    path: '/theme/colors/background',
    message:
      'Contrast cannot be verified against a transparent background. Supply the host surface color for a check.',
    origin: 'default',
    status: 'uncheckable',
    severity: 'info',
    viewport,
  };
  /** The authored axis size is small; its fix targets `authored` exactly as written. */
  const smallAxis = (authored: ChartSpec): DesignDiagnostic => ({
    code: 'type.small-axis',
    path: '/theme/fonts/sizes/axisTick',
    message: 'Axis labels are smaller than the 12px editorial target.',
    origin: 'author',
    status: 'failed',
    severity: 'info',
    viewport,
    fix: {
      label: 'Use 12px axis labels',
      precondition: JSON.stringify(authored),
      changes: [{ op: 'set', path: '/theme/fonts/sizes/axisTick', value: 12 }],
    },
  });
  const paint: DesignDiagnostic = {
    code: 'paint.unresolved',
    path: '/encoding/color/scale/range/1',
    message:
      '"var(--brand)" needs a browser to compute this color, so /encoding/color/scale/range ' +
      'falls back to its default. Use a concrete color, a fallback such as var(--brand, #1b7fa3), ' +
      'or a theme role such as var(--oc-text).',
    origin: 'author',
    status: 'failed',
    severity: 'warning',
    viewport,
  };

  /**
   * Each country keeps one rank (its color) on a ramp whose second stop only a browser can
   * resolve, and the authored axis labels are small, so two unrelated diagnostics must survive.
   */
  function rankedSpec(rows: DataRow[] = bubbleRows()): ChartSpec {
    const spec = bubbleSpec(
      rows.map((row) => ({ ...row, rank: COUNTRIES.indexOf(String(row.country)) })),
    );
    return {
      ...spec,
      theme: { fonts: { sizes: { axisTick: 10 } } },
      encoding: {
        ...spec.encoding,
        color: {
          field: 'rank',
          type: 'quantitative',
          scale: { range: ['#ffffff', 'var(--brand)'] },
        },
      },
    } as ChartSpec;
  }

  function diagnose<T>(compile: (options: CompileOptions) => T) {
    const diagnostics: DesignDiagnostic[] = [];
    const warnings: string[] = [];
    const result = compile({
      ...compileOptions,
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
      onWarn: (message) => warnings.push(message),
    });
    return { result, diagnostics, warnings };
  }

  // Membership only: larger bubbles paint first, an order other suites own.
  const frameKeys = (frame: Array<{ key: string }>) => frame.map(({ key }) => key).sort();
  const pointCountries = (marks: Mark[]) =>
    marks.flatMap((mark) => (mark.type === 'point' ? [mark.data.country] : []));

  it('accepts a key that recurs once per period and keeps every other diagnostic', () => {
    const spec = rankedSpec();
    const before = structuredClone(spec);
    const expected = [contrast, smallAxis(spec), paint];

    const playback = diagnose((options) => compileChartPlayback(spec, options));
    expect(playback.diagnostics).toEqual(expected);
    expect([...playback.result.keys].sort()).toEqual(COUNTRIES);
    for (const t of [0, 1, 2]) {
      expect(frameKeys(playback.result.marksAt(t))).toEqual(COUNTRIES);
    }

    const chart = diagnose((options) => compileChart(spec, options));
    expect(chart.diagnostics).toEqual(expected);
    expect(pointCountries(chart.result.marks).sort()).toEqual(COUNTRIES);
    expect(spec).toEqual(before);
  });

  it('still reports a static chart whose keys repeat or go missing', () => {
    const rows = bubbleRows();
    const firstYear = rows.filter((row) => row.year === 2000);
    const unkeyed = firstYear.map((row, index) => (index === 2 ? { ...row, country: null } : row));
    const [valid, repeated, missing] = [firstYear, rows, unkeyed].map((data) =>
      staticSpec(rankedSpec(data)),
    );
    // Near miss: one row per country without time is a valid static identity.
    expect(diagnose((options) => compileChart(valid, options)).diagnostics).toEqual([
      contrast,
      smallAxis(valid),
      paint,
    ]);
    // The same rows without time: every country repeats three times.
    expect(diagnose((options) => compileChart(repeated, options)).diagnostics).toEqual([
      invalidKey,
      contrast,
      smallAxis(repeated),
      paint,
    ]);
    expect(diagnose((options) => compileChart(missing, options)).diagnostics).toEqual([
      invalidKey,
      contrast,
      smallAxis(missing),
      paint,
    ]);
  });

  it('rejects two rows for one key in the same period through both entry points', () => {
    const rows = [...bubbleRows(), { ...bubbleRows()[4], gdp: 5 }];
    const message =
      "Invalid spec:\n/data: Spec error: 2 rows have country = 'Borea' and year = 2001. Aggregate them first.";
    for (const compile of [compileChartPlayback, compileChart]) {
      const diagnostics: DesignDiagnostic[] = [];
      expect(() =>
        compile(rankedSpec(rows), {
          ...compileOptions,
          onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
        }),
      ).toThrow(message);
      expect(diagnostics).toEqual([]);
    }
  });

  it('warns about one row without a key and draws the rest without a false identity error', () => {
    const rows = bubbleRows().map((row, index) => (index === 4 ? { ...row, country: null } : row));
    const skipped = "Skipped 1 row. In the first skipped row, 'country' has a missing key 'null'.";
    const spec = rankedSpec(rows);
    const playback = diagnose((options) => compileChartPlayback(spec, options));
    expect(playback.diagnostics).toEqual([contrast, smallAxis(spec), paint]);
    expect(playback.warnings).toEqual([skipped]);
    // Borea lost its 2001 row; the frame at that period fills it from its neighbours.
    expect(frameKeys(playback.result.marksAt(1))).toEqual(COUNTRIES);

    const chart = diagnose((options) => compileChart(spec, options));
    expect(chart.diagnostics).toEqual([contrast, smallAxis(spec), paint]);
    expect(chart.warnings).toEqual([skipped]);
  });

  it('reports no false identity error when the envelope falls back to the authored rows', () => {
    const rows = bubbleRows().map((row) => ({ ...row, gdp: null }));
    const missing: DesignDiagnostic = {
      code: 'data.missing',
      path: '/data',
      message:
        '12 observations have no gdp. Missing values are not zero; explain omissions or gaps in the methodology.',
      origin: 'author',
      status: 'failed',
      severity: 'warning',
      viewport,
    };
    const spec = rankedSpec(rows);
    const playback = diagnose((options) => compileChartPlayback(spec, options));
    expect(playback.result.marksAt(0)).toEqual([]);
    expect(playback.diagnostics).toEqual([missing, contrast, smallAxis(spec), paint]);
    const chart = diagnose((options) => compileChart(spec, options));
    expect(chart.result.marks).toEqual([]);
    expect(chart.diagnostics).toEqual([missing, contrast, smallAxis(spec), paint]);
  });

  it('keeps the axis advice without a JSON fix when the playback data holds a bigint', () => {
    const spec = rankedSpec(bubbleRows().map((row) => ({ ...row, sourceId: 42n })));
    const { fix: _fix, ...advice } = smallAxis(rankedSpec());
    for (const compile of [compileChartPlayback, compileChart]) {
      expect(diagnose((options) => compile(spec, options)).diagnostics).toEqual([
        contrast,
        advice,
        paint,
      ]);
    }
  });

  it.each([
    { name: 'drawn frames', rows: bubbleRows() },
    { name: 'the empty fallback', rows: bubbleRows().map((row) => ({ ...row, gdp: null })) },
  ])('suggests an axis fix that applies to the authored spec and undoes cleanly with $name', ({
    rows,
  }) => {
    const spec = rankedSpec(rows);
    const authored = JSON.stringify(spec);
    for (const compile of [compileChartPlayback, compileChart]) {
      const { diagnostics } = diagnose((options) => compile(spec, options));
      const fix = diagnostics.find(({ code }) => code === 'type.small-axis')!.fix!;
      const { spec: next, inverse } = applySpecPatch(spec, fix);
      expect(next).toEqual({ ...spec, theme: { fonts: { sizes: { axisTick: 12 } } } });
      expect(JSON.stringify(spec)).toBe(authored);
      // The patched chart keeps every other diagnostic.
      expect(diagnose((options) => compile(next as ChartSpec, options)).diagnostics).toEqual(
        diagnostics.filter(({ code }) => code !== 'type.small-axis'),
      );
      expect(() => applySpecPatch(next, fix)).toThrow(
        'This suggestion is stale. Review the current document again.',
      );
      expect(JSON.stringify(applySpecPatch(next, inverse).spec)).toBe(authored);
    }
  });
});
