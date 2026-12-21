import type { DataRow, Mark, PointMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { getChartRenderer, registerChartRenderer } from '../../charts/registry';
import { createFrameDrawer } from '../../charts/scatter/playback-frames';
import { compileChartPlayback } from '../chart-playback';
import type { ChartPlayback, FrameMark } from '../chart-types';
import { bubbleRows, bubbleSpec, compileOptions, syntheticRows, YEARS } from './chart-fixtures';

function compile(rows: DataRow[] = bubbleRows(), overrides = {}): ChartPlayback {
  return compileChartPlayback(bubbleSpec(rows, overrides), compileOptions);
}

function point(frame: FrameMark[], key: string): PointMark {
  const found = frame.find((entry) => entry.key === key);
  if (!found || found.mark.type !== 'point') throw new Error(`no point for ${key}`);
  return found.mark;
}

function presence(playback: ChartPlayback, key: string, t: number): number {
  const found = playback.marksAt(t).find((entry) => entry.key === key);
  if (!found) throw new Error(`no frame mark for ${key}`);
  return found.presence;
}

function without(rows: DataRow[], country: string, years: number[]): DataRow[] {
  return rows.filter((row) => !(row.country === country && years.includes(Number(row.year))));
}

describe('spike: the frozen frame', () => {
  it('reports the missing key if a frozen frame reaches an unexpanded mark', () => {
    const { frame } = compile();
    const spec = { ...frame.spec, markType: 'density' as const };
    expect(() => createFrameDrawer({ ...frame, spec }, compileOptions.width)).toThrow(
      /invariant.*"density"/i,
    );
  });

  it('leaves the non-mark layout untouched and identical across frames', () => {
    const playback = compile();
    const layout = playback.frame.layout;
    const before = JSON.stringify(layout);
    for (const t of [0, 0.5, 1, 2]) playback.marksAt(t);
    expect(playback.frame.layout).toBe(layout);
    expect(JSON.stringify(playback.frame.layout)).toBe(before);
    expect(layout.marks).toEqual([]);
  });

  it('draws each period’s rows on scales frozen over every period', () => {
    const playback = compile();
    const { chartArea, scales } = playback.frame;
    const domain = (scale: unknown) => (scale as { domain(): number[] }).domain();
    // gdp runs 120 to 9,000 across all three years and nices to [100, 10000]; life spans 40 to 74.
    expect(domain(scales.x?.scale)).toEqual([100, 10000]);
    expect(domain(scales.y?.scale)).toEqual([40, 74]);
    const cx = (gdp: number) => chartArea.x + ((Math.log10(gdp) - 2) / 2) * chartArea.width;
    const cy = (life: number) =>
      chartArea.y + chartArea.height - ((life - 40) / 34) * chartArea.height;
    // pop runs 1M to 12M across the run; radii cover the point default 3 to 30px by area.
    const r = (pop: number) => 3 + (27 * (Math.sqrt(pop) - 1000)) / (Math.sqrt(12e6) - 1000);
    // Base order draws the largest bubbles first: Dorne peaks at 12M, Avalon at 3M.
    const order = ['Dorne', 'Cydonia', 'Borea', 'Avalon'];
    YEARS.forEach((year, period) => {
      const rows = bubbleRows().filter((row) => row.year === year);
      const expected = order.map((key) => {
        const row = rows.find((candidate) => candidate.country === key) as DataRow;
        return [
          key,
          expect.closeTo(cx(Number(row.gdp)), 6),
          expect.closeTo(cy(Number(row.life)), 6),
          expect.closeTo(r(Number(row.pop)), 6),
        ];
      });
      const drawn = playback.marksAt(period).map(({ key, mark }) => {
        const { cx, cy, r } = mark as PointMark;
        return [key, cx, cy, r];
      });
      expect(drawn).toEqual(expected);
    });
  });
});

describe('frames', () => {
  it('plays wrapped observations with inferred positions without changing the source', () => {
    const values = bubbleRows();
    const input = {
      mark: 'point',
      data: { values },
      encoding: {
        x: { field: 'gdp' },
        y: { field: 'life' },
        time: { field: 'year', type: 'temporal' },
        key: { field: 'country', type: 'nominal' },
      },
    } as const;
    const original = structuredClone(input);
    const playback = compileChartPlayback(input, compileOptions);
    expect(playback.observedAt('Avalon', 1)).toEqual({
      periodLabel: '2001',
      filled: false,
      values: { gdp: '400', life: '55' },
    });
    expect(playback.warnings).toEqual([
      'Inferred encoding.x.type as "quantitative" from data values for field "gdp"',
      'Inferred encoding.y.type as "quantitative" from data values for field "life"',
    ]);
    expect(input).toEqual(original);
  });

  it('returns one entry per base key, in base order, at every t', () => {
    const playback = compile();
    // Largest peak population first, so small bubbles draw on top.
    expect(playback.keys).toEqual(['Dorne', 'Cydonia', 'Borea', 'Avalon']);
    for (const t of [0, 0.3, 1, 1.9, 2]) {
      expect(playback.marksAt(t).map((entry) => entry.key)).toEqual(playback.keys);
    }
    expect(playback.base.marks.filter((mark) => mark.type === 'point')).toHaveLength(4);
  });

  it('draws all 200 keys at fractional playheads while keys enter, leave and skip a year', () => {
    // 200 keys over 1900-1909: K0000 leaves after 1904, K0001 enters in 1903, K0002 skips 1904.
    const rows = syntheticRows(200, 10).filter((row) => {
      const period = Number(row.year) - 1900;
      if (row.country === 'K0000') return period <= 4;
      if (row.country === 'K0001') return period >= 3;
      if (row.country === 'K0002') return period !== 4;
      return true;
    });
    const playback = compile(rows);
    const playheads = [0.37, 2.75, 4.5, 8.63];
    expect(new Set(playback.keys).size).toBe(200);
    for (const t of playheads) {
      const frame = playback.marksAt(t);
      expect(frame.map(({ key }) => key)).toEqual(playback.keys);
      const undrawn = frame.filter(({ mark }) => {
        const { cx, cy, r } = mark as PointMark;
        return mark.type !== 'point' || ![cx, cy, r].every(Number.isFinite);
      });
      expect(undrawn).toEqual([]);
    }
    // Leaving fades out over the first half of 1904-1905, entering fades in over the second
    // half of 1902-1903, and the skipped year interpolates at full presence.
    expect(
      playheads.map((t) => ['K0000', 'K0001', 'K0002'].map((key) => presence(playback, key, t))),
    ).toEqual([
      [1, 0, 1],
      [1, 0.5, 1],
      [0, 1, 1],
      [0, 1, 1],
    ]);
  });

  // Work budget in place of a wall-clock one (timings live in chart-playback.bench.ts): a frame
  // is one renderer pass over every key, and asking for the same playhead again draws nothing.
  it('draws a frame of 200 keys in one renderer pass and reuses it at the same playhead', () => {
    const point = getChartRenderer('point');
    if (!point) throw new Error('point renderer missing');
    let passes = 0;
    const dispose = registerChartRenderer('point', (...args) => {
      passes++;
      return point(...args);
    });
    try {
      const playback = compile(syntheticRows(200, 10));
      passes = 0;
      expect(playback.marksAt(4.37)).toHaveLength(200);
      playback.marksAt(4.37);
      playback.marksAt(6.5);
      expect(passes).toBe(2);
    } finally {
      dispose();
    }
  });

  it('clamps t to the periods', () => {
    const playback = compile();
    expect(point(playback.marksAt(-3), 'Avalon').cx).toBe(point(playback.marksAt(0), 'Avalon').cx);
    expect(point(playback.marksAt(99), 'Avalon').cx).toBe(point(playback.marksAt(2), 'Avalon').cx);
  });

  it('keeps every region’s color when a region is absent in some periods', () => {
    const rows = [
      ...bubbleRows(),
      { country: 'Erewhon', region: 'Island', year: 2002, gdp: 700, life: 58, pop: 500_000 },
    ];
    const playback = compile(rows);
    for (const key of ['Avalon', 'Cydonia']) {
      expect(point(playback.marksAt(0), key).fill).toEqual(point(playback.marksAt(2), key).fill);
    }
    expect(point(playback.marksAt(2), 'Erewhon').fill).not.toEqual(
      point(playback.marksAt(2), 'Avalon').fill,
    );
  });

  it('keeps one point opacity when the key count crosses 200 between periods', () => {
    // 150 keys in 1900, 250 keys in 1901.
    const rows = syntheticRows(250, 2).filter(
      (row) => row.year === 1901 || Number(String(row.country).slice(1)) < 150,
    );
    const playback = compile(rows);
    const opacities = new Set(
      [0, 0.5, 1].flatMap((t) =>
        playback.marksAt(t).map((entry) => (entry.mark as PointMark).fillOpacity),
      ),
    );
    expect([...opacities]).toEqual([playback.frame.pointOpacity]);
  });

  it.each([
    [199, undefined, 0.85],
    [200, undefined, 0.72],
    [200, 0, 0],
    [200, 0.43, 0.43],
  ] as const)('freezes the visible blue ink across %i points and explicit alpha %s', (count, alpha, expected) => {
    const data = syntheticRows(count, 2).filter(
      (row) => row.year === 1901 || row.country === 'K0000',
    );
    const playback = compile(data, {
      theme: {
        colors: { categorical: ['#0066a7', '#0b4c39', '#0b4c39', '#0b4c39', '#0b4c39', '#0b4c39'] },
      },
      mark: alpha === undefined ? 'point' : { type: 'point', fillOpacity: alpha },
    });
    expect(playback.frame.pointOpacity).toBe(expected);
    for (const t of [0, 0.5, 1]) {
      expect(point(playback.marksAt(t), 'K0000')).toMatchObject({
        fill: '#0066a7',
        fillOpacity: expected,
      });
    }
    expect(point(playback.marksAt(1), 'K0001')).toMatchObject({
      fill: '#0b4c39',
      fillOpacity: expected,
    });
  });

  it('draws no trendline with time', () => {
    const playback = compile();
    const isTrend = (mark: Mark) => mark.type !== 'point' && mark.type !== 'textMark';
    expect(playback.base.marks.some(isTrend)).toBe(false);
    expect(playback.marksAt(1).some((entry) => isTrend(entry.mark))).toBe(false);
  });
});

describe('gaps', () => {
  it('interpolates interior gaps without fading, geometrically on a log axis', () => {
    const playback = compile(without(bubbleRows(), 'Avalon', [2001]));
    expect(presence(playback, 'Avalon', 1)).toBe(1);
    expect(presence(playback, 'Avalon', 0.5)).toBe(1);
    const x = playback.frame.scales.x?.scale as (value: number) => number;
    expect(point(playback.marksAt(1), 'Avalon').cx).toBeCloseTo(x(Math.sqrt(120 * 1500)), 6);
  });

  it('fades a dropped period out and back in', () => {
    const playback = compile(without(bubbleRows(), 'Avalon', [2001]), {
      playback: { gaps: 'drop' },
    });
    const at = (t: number) => presence(playback, 'Avalon', t);
    expect([at(0), at(0.25), at(0.5), at(1), at(1.5), at(1.75), at(2)]).toEqual([
      1, 0.5, 0, 0, 0, 0.5, 1,
    ]);
  });

  it('warns with a count when values <= 0 on a log x axis become absent', () => {
    const rows = bubbleRows().map((row) =>
      row.country === 'Dorne' && row.year !== 2000
        ? { ...row, gdp: row.year === 2001 ? 0 : -5 }
        : row,
    );
    const warnings: string[] = [];
    const playback = compileChartPlayback(bubbleSpec(rows), {
      ...compileOptions,
      onWarn: (message) => warnings.push(message),
    });
    const expected =
      "2 values <= 0 in 'gdp' can't sit on a log scale, so playback treats them as missing.";
    expect(playback.warnings).toEqual([expected]);
    expect(warnings).toEqual([expected]);
  });
});

describe('entering and leaving', () => {
  // Erewhon appears in 2001; Dorne leaves after 2001.
  const rows = [
    ...without(bubbleRows(), 'Dorne', [2002]),
    { country: 'Erewhon', region: 'South', year: 2001, gdp: 700, life: 58, pop: 500_000 },
    { country: 'Erewhon', region: 'South', year: 2002, gdp: 800, life: 59, pop: 600_000 },
  ];

  it('fades a leaving key out over the first half of the interval, holding its last values', () => {
    const playback = compile(rows);
    expect([1, 1.25, 1.5, 2].map((t) => presence(playback, 'Dorne', t))).toEqual([1, 0.5, 0, 0]);
    expect(point(playback.marksAt(1.25), 'Dorne').cx).toBe(point(playback.marksAt(1), 'Dorne').cx);
  });

  it('fades an entering key in over the second half, holding its first values', () => {
    const playback = compile(rows);
    expect([0, 0.5, 0.75, 1].map((t) => presence(playback, 'Erewhon', t))).toEqual([0, 0, 0.5, 1]);
    expect(point(playback.marksAt(0.75), 'Erewhon').cx).toBe(
      point(playback.marksAt(1), 'Erewhon').cx,
    );
  });

  it('computes presence as a pure function of t', () => {
    const playback = compile(rows);
    const fresh = compile(rows);
    playback.marksAt(2);
    playback.marksAt(0);
    expect(playback.marksAt(1.25)).toEqual(fresh.marksAt(1.25));
  });
});

describe('text and labels', () => {
  it('formats observed values with the frozen formatter at every period', () => {
    const playback = compile();
    const observed = (key: string) => YEARS.map((_, period) => playback.observedAt(key, period));
    // One formatter per field for the whole run: 1,500 reads 1.5k because gdp reaches 9,000.
    expect(observed('Avalon')).toEqual([
      {
        periodLabel: '2000',
        filled: false,
        values: { region: 'North', gdp: '120', life: '50', pop: '1M' },
      },
      {
        periodLabel: '2001',
        filled: false,
        values: { region: 'North', gdp: '400', life: '55', pop: '2M' },
      },
      {
        periodLabel: '2002',
        filled: false,
        values: { region: 'North', gdp: '1.5k', life: '60', pop: '3M' },
      },
    ]);
    expect(observed('Dorne').map((entry) => entry?.values.pop)).toEqual(['4M', '8M', '12M']);
  });

  it('labels the playback.labels keys at every frame and no other points', () => {
    const playback = compile(bubbleRows(), { playback: { labels: ['Cydonia'] } });
    for (const t of [0, 0.5, 2]) {
      const overlays = playback.overlaysAt(t);
      expect(overlays.map((entry) => entry.key)).toEqual([
        'oc-playback-period',
        'oc-playback-label|Cydonia',
      ]);
      const label = overlays[1].mark;
      expect(label.type === 'textMark' && label.text).toBe('Cydonia');
    }
  });

  it('reports the nearest period’s observed values, flagging gap-filled ones', () => {
    const playback = compile(without(bubbleRows(), 'Avalon', [2001]));
    expect(playback.observedAt('Avalon', 0.4)).toMatchObject({
      periodLabel: '2000',
      filled: false,
    });
    expect(playback.observedAt('Avalon', 0.6)).toMatchObject({ periodLabel: '2001', filled: true });
    expect(playback.observedAt('Nowhere', 1)).toBeNull();
  });

  it('describes a frame with its period', () => {
    const playback = compile();
    expect(playback.describe(2)).toBe('2002: 4 of 4 points shown.');
  });

  it('describes the period the playhead has reached, like the period label', () => {
    expect(compile().describe(1.6)).toBe('2001: 4 of 4 points shown.');
  });

  it('labels periods and resolves timing', () => {
    const playback = compile(bubbleRows(), { playback: { step: 500, loop: true } });
    expect(playback.periodLabels).toEqual(['2000', '2001', '2002']);
    expect(playback.periods.map((period) => period.value)).toEqual(YEARS);
    expect(playback.timing).toMatchObject({ durationMs: 1000, loop: true, holdEndMs: 1500 });
  });

  it('draws trails for the named keys only', () => {
    const playback = compile(bubbleRows(), { playback: { trails: ['Borea'] } });
    expect(playback.trailsAt(1.5).map((trail) => trail.key)).toEqual(['Borea']);
    expect(compile().trailsAt(1.5)).toEqual([]);
  });
});

describe('warnings', () => {
  function warningsFor(rows: DataRow[], overrides = {}): string[] {
    return compileChartPlayback(bubbleSpec(rows, overrides), compileOptions).warnings;
  }

  it('warns and plays nothing with fewer than two periods', () => {
    const rows = bubbleRows().filter((row) => row.year === 2000);
    const playback = compileChartPlayback(bubbleSpec(rows), compileOptions);
    expect(playback.periods).toHaveLength(1);
    expect(playback.warnings).toEqual([
      "Playback needs at least two periods with values in 'year' and found 1, so the chart renders as a static chart.",
    ]);
    expect(playback.marksAt(0).map(({ key, presence }) => [key, presence])).toEqual([
      ['Dorne', 1],
      ['Cydonia', 1],
      ['Borea', 1],
      ['Avalon', 1],
    ]);
  });

  it('warns above 1,000 marks per period', () => {
    expect(warningsFor(syntheticRows(1001, 2))).toContain(
      "1001 marks in one period of 'year' is more than the 1,000 that playback draws smoothly in SVG. Filter the data to fewer keys.",
    );
    // At exactly 1,000 only the separate precomputation warning remains.
    expect(warningsFor(syntheticRows(1000, 2))).toEqual([
      "1000 distinct points in 'country' can slow playback precomputation. Filter the data to the points you need.",
    ]);
  });

  it('warns about irregular temporal spacing, naming the range', () => {
    const rows = [1960, 1970, 1980, 1985].map((year, index) => ({
      country: 'Avalon',
      region: 'North',
      year,
      gdp: 100 * (index + 1),
      life: 50 + index,
      pop: 1000,
    }));
    const warning = warningsFor(rows).find((message) => /spaced evenly/.test(message));
    expect(warning).toContain('5 to 10 years');
    expect(warningsFor(bubbleRows()).some((message) => /spaced evenly/.test(message))).toBe(false);
  });

  it('warns below 50ms of playback per period', () => {
    expect(warningsFor(bubbleRows(), { playback: { step: 40 } })).toEqual([
      "Playback gives each period 40ms, under 50ms. Set a longer playback.duration or a coarser timeUnit on 'year'.",
    ]);
    expect(warningsFor(bubbleRows(), { playback: { step: 50 } })).toEqual([]);
  });

  it('warns when the matrix passes 2,000,000 cells, naming the counts', () => {
    // 1,001 keys x 700 periods x 3 channels; each key present in two adjacent periods only.
    const rows: DataRow[] = [];
    for (let key = 0; key < 1001; key++) {
      for (const offset of [0, 1]) {
        rows.push({
          country: `K${key}`,
          region: 'North',
          year: 1300 + ((key + offset) % 700),
          gdp: 100 + key,
          life: 50,
          pop: 1000,
        });
      }
    }
    const warning = warningsFor(rows).find((message) => /cells/.test(message));
    expect(warning).toContain('1001');
    expect(warning).toContain('700');
  });
});
