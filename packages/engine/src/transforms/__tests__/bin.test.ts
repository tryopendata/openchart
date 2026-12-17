import { describe, expect, it } from 'vitest';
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

  it('bins with explicit maxbins', () => {
    const result = runBin(data, {
      bin: { maxbins: 5 },
      field: 'value',
      as: 'binned',
    });
    // Five bins over [2, 23] nice to a step of 5 starting at 2.
    expect(result.map((r) => r.binned)).toEqual([2, 7, 12, 17, 22]);
  });

  it('bins with explicit step', () => {
    const result = runBin(data, {
      bin: { step: 10 },
      field: 'value',
      as: 'binned',
    });
    // Step=10 from extent [2,23]: bins at 2, 12, 22
    expect(result.map((r) => r.binned)).toEqual([2, 2, 12, 12, 22]);
  });

  it('produces [start, end] when as is a tuple', () => {
    const result = runBin(data, {
      bin: { step: 10 },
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
