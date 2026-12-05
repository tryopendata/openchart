import type { TimeUnitTransform } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { runTransforms } from '../index';
import { runTimeUnit } from '../timeunit';

describe('runTimeUnit', () => {
  // Use a specific date: 2024-03-15 14:30:45.123 (Friday)
  const testDate = new Date(2024, 2, 15, 14, 30, 45, 123);
  const data = [{ ts: testDate }];

  describe('single time units', () => {
    it('extracts year', () => {
      const result = runTimeUnit(data, { timeUnit: 'year', field: 'ts', as: 'y' });
      expect(result[0].y).toBe(2024);
    });

    it('extracts quarter', () => {
      const result = runTimeUnit(data, { timeUnit: 'quarter', field: 'ts', as: 'q' });
      expect(result[0].q).toBe(1); // March is Q1
    });

    it('extracts month (0-indexed)', () => {
      const result = runTimeUnit(data, { timeUnit: 'month', field: 'ts', as: 'm' });
      expect(result[0].m).toBe(2); // March = 2
    });

    it('extracts day of week', () => {
      const result = runTimeUnit(data, { timeUnit: 'day', field: 'ts', as: 'd' });
      expect(result[0].d).toBe(5); // Friday
    });

    it('extracts date (day of month)', () => {
      const result = runTimeUnit(data, { timeUnit: 'date', field: 'ts', as: 'd' });
      expect(result[0].d).toBe(15);
    });

    it('extracts hours', () => {
      const result = runTimeUnit(data, { timeUnit: 'hours', field: 'ts', as: 'h' });
      expect(result[0].h).toBe(14);
    });

    it('extracts minutes', () => {
      const result = runTimeUnit(data, { timeUnit: 'minutes', field: 'ts', as: 'min' });
      expect(result[0].min).toBe(30);
    });

    it('extracts seconds', () => {
      const result = runTimeUnit(data, { timeUnit: 'seconds', field: 'ts', as: 's' });
      expect(result[0].s).toBe(45);
    });

    it('extracts milliseconds', () => {
      const result = runTimeUnit(data, { timeUnit: 'milliseconds', field: 'ts', as: 'ms' });
      expect(result[0].ms).toBe(123);
    });

    it('extracts week number', () => {
      const result = runTimeUnit(data, { timeUnit: 'week', field: 'ts', as: 'w' });
      expect(typeof result[0].w).toBe('number');
      expect(result[0].w).toBeGreaterThan(0);
      expect(result[0].w).toBeLessThanOrEqual(53);
    });

    it('extracts dayofyear', () => {
      const result = runTimeUnit(data, { timeUnit: 'dayofyear', field: 'ts', as: 'doy' });
      expect(typeof result[0].doy).toBe('number');
      // March 15 is day 75 in a leap year (2024)
      expect(result[0].doy).toBe(75);
    });
  });

  describe('compound time units', () => {
    it('extracts yearmonth', () => {
      const result = runTimeUnit(data, { timeUnit: 'yearmonth', field: 'ts', as: 'ym' });
      expect(result[0].ym).toBe('2024-03');
    });

    it('extracts yearmonthdate', () => {
      const result = runTimeUnit(data, { timeUnit: 'yearmonthdate', field: 'ts', as: 'ymd' });
      expect(result[0].ymd).toBe('2024-03-15');
    });

    it('extracts monthdate', () => {
      const result = runTimeUnit(data, { timeUnit: 'monthdate', field: 'ts', as: 'md' });
      expect(result[0].md).toBe('03-15');
    });

    it('extracts hoursminutes', () => {
      const result = runTimeUnit(data, { timeUnit: 'hoursminutes', field: 'ts', as: 'hm' });
      expect(result[0].hm).toBe('14:30');
    });
  });

  describe('date parsing', () => {
    it('parses ISO string dates', () => {
      const stringData = [{ ts: '2024-03-15T14:30:00Z' }];
      const result = runTimeUnit(stringData, { timeUnit: 'year', field: 'ts', as: 'y' });
      expect(result[0].y).toBe(2024);
    });

    it('parses numeric timestamps', () => {
      const numData = [{ ts: testDate.getTime() }];
      const result = runTimeUnit(numData, { timeUnit: 'year', field: 'ts', as: 'y' });
      expect(result[0].y).toBe(2024);
    });

    it('returns null for unparseable dates', () => {
      const badData = [{ ts: 'not-a-date' }];
      const result = runTimeUnit(badData, { timeUnit: 'year', field: 'ts', as: 'y' });
      expect(result[0].y).toBeNull();
    });

    it('returns null for null values', () => {
      const nullData = [{ ts: null }];
      const result = runTimeUnit(nullData, { timeUnit: 'year', field: 'ts', as: 'y' });
      expect(result[0].y).toBeNull();
    });
  });

  it('preserves existing fields', () => {
    const extraData = [{ ts: testDate, label: 'test' }];
    const result = runTimeUnit(extraData, { timeUnit: 'year', field: 'ts', as: 'y' });
    expect(result[0].label).toBe('test');
    expect(result[0].ts).toBe(testDate);
  });

  it('handles empty data', () => {
    const result = runTimeUnit([], { timeUnit: 'year', field: 'ts', as: 'y' });
    expect(result).toHaveLength(0);
  });
});

// Every timezone case restores the process environment even when an assertion fails.
describe.each([
  ['UTC', 0],
  ['America/New_York', 300],
  ['Asia/Tokyo', -540],
] as const)('explicit UTC time units in %s', (zone, offset) => {
  const inZone = (check: () => void) => {
    const previous = process.env.TZ;
    try {
      process.env.TZ = zone;
      expect(new Date('2021-01-01T00:00:00Z').getTimezoneOffset()).toBe(offset);
      check();
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  };

  it('keeps years and ISO week-years on their own boundaries', () =>
    inZone(() => {
      const rows = [{ ts: '2020-05-01' }, { ts: '2020-01-30' }, { ts: '2018-12-31' }];
      expect(
        runTransforms(rows, [
          { timeUnit: 'yearquarter', field: 'ts', as: 'quarter', utc: true },
          { timeUnit: 'yearweek', field: 'ts', as: 'week', utc: true },
        ]),
      ).toEqual([
        { ts: '2020-05-01', quarter: '2020-Q2', week: '2020-W18' },
        { ts: '2020-01-30', quarter: '2020-Q1', week: '2020-W05' },
        { ts: '2018-12-31', quarter: '2018-Q4', week: '2019-W01' },
      ]);
    }));

  it('parses supported UTC inputs through the transform pipeline', () =>
    inZone(() => {
      const rows = [
        { ts: '2020' },
        { ts: '2020-03' },
        { ts: '2020-03-01' },
        { ts: '2020-03-01T10:15' },
        { ts: '2020-03-01T10:15:30.5' },
        { ts: '2020-03-01T01:00+02:00' },
        { ts: '2020-03-01T23:00-02:00' },
        { ts: 0 },
        { ts: new Date('2020-02-29T12:00Z') },
      ];
      expect(
        runTransforms(rows, [{ timeUnit: 'yearmonthdate', field: 'ts', as: 'date', utc: true }]),
      ).toEqual([
        { ts: '2020', date: '2020-01-01' },
        { ts: '2020-03', date: '2020-03-01' },
        { ts: '2020-03-01', date: '2020-03-01' },
        { ts: '2020-03-01T10:15', date: '2020-03-01' },
        { ts: '2020-03-01T10:15:30.5', date: '2020-03-01' },
        { ts: '2020-03-01T01:00+02:00', date: '2020-02-29' },
        { ts: '2020-03-01T23:00-02:00', date: '2020-03-02' },
        { ts: 0, date: '1970-01-01' },
        { ts: new Date('2020-02-29T12:00Z'), date: '2020-02-29' },
      ]);
    }));

  it('reads every component with UTC getters', () =>
    inZone(() => {
      const rows = [{ ts: '2021-01-01T00:15:30.125Z', label: 'boundary' }];
      expect(
        runTransforms(
          rows,
          componentUnits.map((timeUnit) => ({ timeUnit, field: 'ts', as: timeUnit, utc: true })),
        ),
      ).toEqual([
        {
          ts: '2021-01-01T00:15:30.125Z',
          label: 'boundary',
          year: 2021,
          quarter: 1,
          month: 0,
          week: 53,
          day: 5,
          dayofyear: 1,
          date: 1,
          hours: 0,
          minutes: 15,
          seconds: 30,
          milliseconds: 125,
          yearquarter: '2021-Q1',
          yearweek: '2020-W53',
          yearmonth: '2021-01',
          yearmonthdate: '2021-01-01',
          monthdate: '01-01',
          hoursminutes: '00:15',
        },
      ]);
    }));

  it('truncates quarter-end dates to their quarter starts and keeps value forms', () =>
    inZone(() => {
      const rows = [{ ts: '2020-06-30' }, { ts: '2020-09-30' }, { ts: '2020-12-31' }];
      expect(
        runTransforms(rows, [
          { timeUnit: 'yearquarter', field: 'ts', as: 'quarter', utc: true },
          { timeUnit: 'yearquarter', field: 'ts', as: 'start', utc: true, output: 'start' },
        ]),
      ).toEqual([
        { ts: '2020-06-30', quarter: '2020-Q2', start: '2020-04-01' },
        { ts: '2020-09-30', quarter: '2020-Q3', start: '2020-07-01' },
        { ts: '2020-12-31', quarter: '2020-Q4', start: '2020-10-01' },
      ]);
    }));

  it('overwrites the source field with each period start', () =>
    inZone(() => {
      const rows = [
        { ts: '2021-01-01', label: 'week-year' },
        { ts: '2020-05-06T23:45', label: 'quarter' },
      ];
      const expected = [
        ['2021-01-01', '2020-01-01'],
        ['2021-01-01', '2020-04-01'],
        ['2021-01-01', '2020-05-01'],
        ['2020-12-28', '2020-05-04'],
        ['2021-01-01', '2020-05-06'],
      ];
      for (const [index, timeUnit] of truncatingUnits.entries()) {
        expect(
          runTransforms(rows, [{ timeUnit, field: 'ts', as: 'ts', utc: true, output: 'start' }]),
        ).toEqual([
          { ts: expected[index][0], label: 'week-year' },
          { ts: expected[index][1], label: 'quarter' },
        ]);
      }
      expect(rows).toEqual([
        { ts: '2021-01-01', label: 'week-year' },
        { ts: '2020-05-06T23:45', label: 'quarter' },
      ]);
    }));

  it('defaults date-only fields to UTC', () =>
    inZone(() => {
      const rows = [{ ts: '2021-01-01' }];
      const transforms = [
        { timeUnit: 'year', field: 'ts', as: 'year' },
        { timeUnit: 'yearmonth', field: 'ts', as: 'yearmonth' },
      ] satisfies TimeUnitTransform[];
      expect(runTransforms(rows, transforms)).toEqual([
        { ts: '2021-01-01', year: 2021, yearmonth: '2021-01' },
      ]);
    }));

  it('keeps legacy local results when explicitly selected', () =>
    inZone(() => {
      const rows = [{ ts: '2021-01-01' }];
      const expected =
        zone === 'America/New_York'
          ? [{ ts: '2021-01-01', year: 2020, yearmonth: '2020-12' }]
          : [{ ts: '2021-01-01', year: 2021, yearmonth: '2021-01' }];
      const transforms = [
        { timeUnit: 'year', field: 'ts', as: 'year' },
        { timeUnit: 'yearmonth', field: 'ts', as: 'yearmonth' },
      ] satisfies TimeUnitTransform[];
      expect(
        runTransforms(
          rows,
          transforms.map((t) => ({ ...t, utc: false, output: 'value' })),
        ),
      ).toEqual(expected);
    }));

  it('uses local components for the new compound units and period starts', () =>
    inZone(() => {
      const rows = [{ ts: '2021-01-04T00:30:00Z' }];
      const transforms = [
        { timeUnit: 'yearquarter', field: 'ts', as: 'quarter' },
        { timeUnit: 'yearweek', field: 'ts', as: 'week' },
        { timeUnit: 'yearweek', field: 'ts', as: 'start', output: 'start' },
      ] satisfies TimeUnitTransform[];
      expect(runTransforms(rows, transforms)).toEqual(
        zone === 'America/New_York'
          ? [
              {
                ts: '2021-01-04T00:30:00Z',
                quarter: '2021-Q1',
                week: '2020-W53',
                start: '2020-12-28',
              },
            ]
          : [
              {
                ts: '2021-01-04T00:30:00Z',
                quarter: '2021-Q1',
                week: '2021-W01',
                start: '2021-01-04',
              },
            ],
      );
    }));

  it('returns null for unreadable UTC dates and preserves other fields', () =>
    inZone(() => {
      const rows = [{ ts: 'bad', label: 1 }, { ts: null, label: 2 }, { label: 3 }];
      expect(runTimeUnit(rows, { timeUnit: 'year', field: 'ts', as: 'year', utc: true })).toEqual([
        { ts: 'bad', label: 1, year: null },
        { ts: null, label: 2, year: null },
        { label: 3, year: null },
      ]);
    }));

  it('falls back to value output for non-truncating units called directly', () =>
    inZone(() => {
      const rows = [{ ts: '2021-01-01T00:15:30.125Z' }];
      expect(
        runTransforms(
          rows,
          nonTruncatingUnits.map((timeUnit) => ({
            timeUnit,
            field: 'ts',
            as: timeUnit,
            utc: true,
            output: 'start',
          })),
        ),
      ).toEqual([
        {
          ts: '2021-01-01T00:15:30.125Z',
          quarter: 1,
          month: 0,
          week: 53,
          day: 5,
          dayofyear: 1,
          date: 1,
          hours: 0,
          minutes: 15,
          seconds: 30,
          milliseconds: 125,
          monthdate: '01-01',
          hoursminutes: '00:15',
        },
      ]);
    }));
});

const truncatingUnits = ['year', 'yearquarter', 'yearmonth', 'yearweek', 'yearmonthdate'] as const;
const nonTruncatingUnits = [
  'quarter',
  'month',
  'week',
  'day',
  'dayofyear',
  'date',
  'hours',
  'minutes',
  'seconds',
  'milliseconds',
  'monthdate',
  'hoursminutes',
] as const;
const componentUnits = [...truncatingUnits, ...nonTruncatingUnits];
