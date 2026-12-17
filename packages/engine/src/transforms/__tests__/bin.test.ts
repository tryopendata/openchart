import type { RectMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { runBin } from '../bin';

describe('runBin', () => {
  const data = [{ value: 2 }, { value: 7 }, { value: 12 }, { value: 18 }, { value: 23 }];

  it('bins with default params (bin: true)', () => {
    const result = runBin(data, { bin: true, field: 'value', as: 'binned' });
    // Ten bins over [2, 23] nice to a step of 2 starting at 2.
    expect(result).toEqual([
      { value: 2, binned: 2 },
      { value: 7, binned: 6 },
      { value: 12, binned: 12 },
      { value: 18, binned: 18 },
      { value: 23, binned: 22 },
    ]);
  });

  it('aligns boundaries to the rounded step when nice is true', () => {
    const result = runBin(data, {
      bin: { maxbins: 5, nice: true },
      field: 'value',
      as: 'binned',
    });
    // Five bins over [2, 23] nice to a step of 5, on boundaries that are multiples of 5.
    expect(result.map((r) => r.binned)).toEqual([0, 5, 10, 15, 20]);
  });

  it('aligns boundaries to an explicit step when nice is true', () => {
    const result = runBin(data, {
      bin: { step: 10, nice: true },
      field: 'value',
      as: 'binned',
    });
    // With nice enabled, a step of 10 puts the boundaries on multiples of 10.
    expect(result.map((r) => r.binned)).toEqual([0, 0, 10, 10, 20]);
  });

  it('produces [start, end] when as is a tuple', () => {
    const result = runBin(data, {
      bin: { step: 10, nice: true },
      field: 'value',
      as: ['bin_start', 'bin_end'],
    });
    expect(result.map((r) => [r.value, r.bin_start, r.bin_end])).toEqual([
      [2, 0, 10],
      [7, 0, 10],
      [12, 10, 20],
      [18, 10, 20],
      [23, 20, 30],
    ]);
  });

  it('anchors bins on the data minimum when nice is false', () => {
    const result = runBin(data, {
      bin: { step: 10, nice: false },
      field: 'value',
      as: ['bin_start', 'bin_end'],
    });
    expect(result.map((r) => [r.value, r.bin_start, r.bin_end])).toEqual([
      [2, 2, 12],
      [7, 2, 12],
      [12, 12, 22],
      [18, 12, 22],
      [23, 22, 32],
    ]);
  });

  it('puts a supplied extent on nice boundaries only when requested', () => {
    const bin = (nice: boolean) =>
      runBin(data, { bin: { extent: [1, 30], step: 10, nice }, field: 'value', as: 'binned' }).map(
        (r) => r.binned,
      );
    expect(bin(true)).toEqual([0, 0, 10, 10, 20]);
    expect(bin(false)).toEqual([1, 1, 11, 11, 21]);
  });

  it('puts negative values on nice boundaries below zero', () => {
    const result = runBin(
      [{ value: -23 }, { value: -20 }, { value: null }, { value: -7 }, { value: -2 }, { value: 3 }],
      { bin: { maxbins: 5, nice: true }, field: 'value', as: ['bin_start', 'bin_end'] },
    );
    // [-23, 3] spans 26, so five bins nice to a step of 5. -20 sits on an edge and opens its bin.
    expect(result.map((r) => [r.value, r.bin_start, r.bin_end])).toEqual([
      [-23, -25, -20],
      [-20, -20, -15],
      [null, null, null],
      [-7, -10, -5],
      [-2, -5, 0],
      [3, 0, 5],
    ]);
  });

  it('keeps values on fractional edges in the bin they open', () => {
    // 0.3 / 0.1 is 2.9999999999999996 in floating point, which would drop 0.3 into the bin below.
    const result = runBin([{ value: 0.1 }, { value: 0.3 }, { value: 0.6 }, { value: 0.7 }], {
      bin: { step: 0.1, nice: true },
      field: 'value',
      as: ['bin_start', 'bin_end'],
    });
    expect(result.map((r) => [r.value, r.bin_start, r.bin_end])).toEqual([
      [0.1, 0.1, 0.2],
      [0.3, 0.3, 0.4],
      [0.6, 0.6, 0.7],
      [0.7, 0.7, 0.8],
    ]);
  });

  it('keeps a value just below a fractional edge out of the bin above', () => {
    // -49.7 - 0.1 is -49.800000000000004, one step below the -49.8 edge, and dividing it by
    // 0.1 rounds up to -498.
    const result = runBin([{ value: -50 }, { value: -49.7 - 0.1 }], {
      bin: { step: 0.1, nice: true },
      field: 'value',
      as: ['bin_start', 'bin_end'],
    });
    expect(result.map((r) => [r.bin_start, r.bin_end])).toEqual([
      [-50, -49.9],
      [-49.9, -49.8],
    ]);
  });

  it('keeps values on fractional edges in their bin when anchored on the extent', () => {
    const result = runBin([{ value: 0.05 }, { value: 0.15 }, { value: 0.6 }], {
      bin: { extent: [0.05, 1], step: 0.1, nice: false },
      field: 'value',
      as: ['bin_start', 'bin_end'],
    });
    expect(result.map((r) => [r.value, r.bin_start, r.bin_end])).toEqual([
      [0.05, 0.05, 0.15],
      [0.15, 0.15, 0.25],
      [0.6, 0.55, 0.65],
    ]);
  });

  it('gives flat data one unit-wide bin that contains it', () => {
    const bin = (nice: boolean) =>
      runBin([{ value: 5.5 }, { value: 5.5 }], {
        bin: { nice },
        field: 'value',
        as: ['bin_start', 'bin_end'],
      }).map((r) => [r.bin_start, r.bin_end]);
    expect(bin(true)).toEqual([
      [5, 6],
      [5, 6],
    ]);
    expect(bin(false)).toEqual([
      [5.5, 6.5],
      [5.5, 6.5],
    ]);
  });

  it('preserves the origin and rounded width of published histograms', () => {
    // The v8 campaign fixture starts at $20 and uses $50 buckets. Shifting the
    // first boundary to zero would move the $50 observation to a different bar.
    const chart = compileChart(
      {
        mark: { type: 'histogram', binCount: 2 },
        data: [{ amount: 20 }, { amount: 50 }, { amount: 70 }, { amount: 111 }],
        encoding: { x: { field: 'amount', type: 'quantitative' } },
      },
      { width: 640, height: 400 },
    );
    expect(
      chart.marks
        .filter((mark): mark is RectMark => mark.type === 'rect')
        .map((bar) => {
          const row = bar.data as Record<string, unknown>;
          return [row.bin_amount, row.bin_amount_end, row.__count];
        }),
    ).toEqual([
      [20, 70, 2],
      [70, 120, 2],
    ]);
  });

  it('counts a compiled histogram in bins on nice boundaries', () => {
    const counts = (x: Record<string, unknown>) =>
      compileChart(
        { mark: 'bar', data, encoding: { x: { field: 'value', ...x }, y: { aggregate: 'count' } } },
        { width: 640, height: 400 },
      )
        .marks.filter((m): m is RectMark => m.type === 'rect')
        .map((bar) => {
          const row = bar.data as Record<string, unknown>;
          return [row.bin_value, row.bin_value_end, row.__count];
        });
    expect(counts({ type: 'quantitative', bin: { maxbins: 5, nice: true } })).toEqual([
      [0, 5, 1],
      [5, 10, 1],
      [10, 15, 1],
      [15, 20, 1],
      [20, 25, 1],
    ]);
    expect(counts({ type: 'quantitative', bin: { step: 10, nice: false } })).toEqual([
      [2, 12, 2],
      [12, 22, 2],
      [22, 32, 1],
    ]);
  });

  it('bins with explicit extent', () => {
    const result = runBin(data, {
      bin: { extent: [0, 30], step: 10 },
      field: 'value',
      as: 'binned',
    });
    // Bins start at 0, 10 and 20 from the extent, not from the data minimum of 2.
    expect(result.map((r) => r.binned)).toEqual([0, 0, 10, 10, 20]);
  });

  it('handles NaN values gracefully', () => {
    const dataWithNaN = [{ value: 5 }, { value: NaN }];
    const result = runBin(dataWithNaN, { bin: true, field: 'value', as: 'binned' });
    expect(result[1].binned).toBeNull();
  });

  it('handles empty data', () => {
    const result = runBin([], { bin: true, field: 'value', as: 'binned' });
    expect(result).toHaveLength(0);
  });

  it('preserves existing fields', () => {
    const dataWithExtra = [{ value: 5, name: 'test' }];
    const result = runBin(dataWithExtra, { bin: true, field: 'value', as: 'binned' });
    expect(result[0].name).toBe('test');
    expect(result[0].value).toBe(5);
  });

  // ---------------------------------------------------------------------------
  // Log-spaced binning
  // ---------------------------------------------------------------------------

  describe('log-spaced binning (scaleType: "log")', () => {
    // Skewed data typical of campaign finance contributions
    const skewedData = [
      { amount: 1 },
      { amount: 5 },
      { amount: 10 },
      { amount: 50 },
      { amount: 100 },
      { amount: 500 },
      { amount: 1000 },
      { amount: 5000 },
    ];

    it('produces log-spaced bin edges', () => {
      const result = runBin(skewedData, {
        bin: { maxbins: 4, scaleType: 'log' },
        field: 'amount',
        as: ['bin_start', 'bin_end'],
      });

      // Four bins split [1, 5000] evenly in log space, at 5000^(k/4). Small values must not
      // collapse into one bin, as they would on a linear scale.
      const edge = (k: number) => expect.closeTo(5000 ** (k / 4), 6);
      expect(result.map((r) => [r.amount, r.bin_start, r.bin_end])).toEqual([
        [1, edge(0), edge(1)],
        [5, edge(0), edge(1)],
        [10, edge(1), edge(2)],
        [50, edge(1), edge(2)],
        [100, edge(2), edge(3)],
        [500, edge(2), edge(3)],
        [1000, edge(3), edge(4)],
        [5000, edge(3), edge(4)],
      ]);
    });

    it('bin edges are equal-width in log space', () => {
      const result = runBin(skewedData, {
        bin: { maxbins: 4, scaleType: 'log' },
        field: 'amount',
        as: ['bin_start', 'bin_end'],
      });

      // Collect unique (start, end) pairs
      const edges = new Map<number, number>();
      for (const row of result) {
        if (row.bin_start !== null) {
          edges.set(row.bin_start as number, row.bin_end as number);
        }
      }

      // Each bin's ratio end/start should be roughly equal (equal in log space)
      const ratios = [...edges.entries()].map(([start, end]) => end / start);
      expect(ratios.length).toBeGreaterThan(1);
      for (const ratio of ratios) {
        expect(ratio).toBeCloseTo(ratios[0], 5);
      }
    });

    it('handles zero and negative values by nulling them', () => {
      const dataWithZero = [{ v: 0 }, { v: -5 }, { v: 10 }, { v: 100 }];
      const result = runBin(dataWithZero, {
        bin: { maxbins: 5, scaleType: 'log' },
        field: 'v',
        as: ['bin_start', 'bin_end'],
      });

      // Zero and negative values should be null (log undefined)
      expect(result[0].bin_start).toBeNull();
      expect(result[1].bin_start).toBeNull();
      // Positive values should be binned
      expect(result[2].bin_start).not.toBeNull();
      expect(result[3].bin_start).not.toBeNull();
    });

    it('produces start/end pair for each row', () => {
      const result = runBin(skewedData, {
        bin: { maxbins: 10, scaleType: 'log' },
        field: 'amount',
        as: ['bin_start', 'bin_end'],
      });

      // Every amount is positive, so every row gets a bin that contains it. The last bin
      // closes on the maximum, give or take floating-point rounding.
      for (const row of result) {
        const amount = row.amount as number;
        expect(row.bin_start as number).toBeLessThanOrEqual(amount);
        expect(row.bin_end as number).toBeGreaterThan(amount * (1 - 1e-12));
        expect(row.bin_end as number).toBeGreaterThan(row.bin_start as number);
      }
    });

    it('works with single-field as (no end)', () => {
      const result = runBin(skewedData, {
        bin: { maxbins: 5, scaleType: 'log' },
        field: 'amount',
        as: 'binned',
      });

      for (const row of result) {
        expect(row).toHaveProperty('binned');
      }
      // Should have multiple distinct bins
      const bins = new Set(result.map((r) => r.binned));
      expect(bins.size).toBeGreaterThanOrEqual(3);
    });

    it('preserves original data fields', () => {
      const dataWithExtra = [{ amount: 100, name: 'test' }];
      const result = runBin(dataWithExtra, {
        bin: { maxbins: 5, scaleType: 'log' },
        field: 'amount',
        as: 'binned',
      });
      expect(result[0].name).toBe('test');
      expect(result[0].amount).toBe(100);
    });
  });
});

it.each(['linear', 'log'] as const)('keeps nonmeasurements unbinned on a %s scale', (scaleType) => {
  const data = [null, undefined, '', ' ', false, true, NaN, Infinity, -Infinity, 'bad'].map(
    (value) => ({ value }),
  );
  const result = runBin([...data, { value: ' 20 ' }], {
    bin: { scaleType },
    field: 'value',
    as: ['start', 'end'],
  });
  expect(result.map((row) => [row.start, row.end])).toEqual([
    ...data.map(() => [null, null]),
    // The one measurement, read from padded text, opens a bin at 20.
    [20, scaleType === 'log' ? 200 : 21],
  ]);
});
