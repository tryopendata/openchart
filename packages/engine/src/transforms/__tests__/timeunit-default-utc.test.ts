import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';
import { runTransforms } from '../index';

function inZone(zone: string, check: () => void) {
  const previous = process.env.TZ;
  try {
    process.env.TZ = zone;
    check();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

describe.each(['UTC', 'America/Los_Angeles', 'Asia/Tokyo'])('date-only defaults in %s', (zone) => {
  it('groups year and month consistently, including null values', () =>
    inZone(zone, () => {
      const rows = [
        { date: '2020-03' },
        { date: '2020-03-01' },
        { date: '2021-01-01' },
        { date: null },
      ];
      expect(
        runTransforms(rows, [
          { timeUnit: 'yearmonth', field: 'date', as: 'month' },
          { timeUnit: 'year', field: 'date', as: 'year' },
        ]),
      ).toEqual([
        { date: '2020-03', month: '2020-03', year: 2020 },
        { date: '2020-03-01', month: '2020-03', year: 2020 },
        { date: '2021-01-01', month: '2021-01', year: 2021 },
        { date: null, month: null, year: null },
      ]);
    }));

  it('uses the same date for quarter, week and period starts', () =>
    inZone(zone, () => {
      expect(
        runTransforms(
          [{ date: '2021-01-04' }],
          [
            { timeUnit: 'yearquarter', field: 'date', as: 'quarter' },
            { timeUnit: 'yearweek', field: 'date', as: 'week' },
            { timeUnit: 'yearquarter', field: 'date', as: 'quarterStart', output: 'start' },
            { timeUnit: 'yearweek', field: 'date', as: 'weekStart', output: 'start' },
          ],
        ),
      ).toEqual([
        {
          date: '2021-01-04',
          quarter: '2021-Q1',
          week: '2021-W01',
          quarterStart: '2021-01-01',
          weekStart: '2021-01-04',
        },
      ]);
    }));
});

it('honors explicit UTC and local overrides for date-only fields', () =>
  inZone('America/Los_Angeles', () => {
    expect(
      runTransforms(
        [{ date: '2021-01-01' }],
        [
          { timeUnit: 'yearmonth', field: 'date', as: 'local', utc: false },
          { timeUnit: 'yearmonth', field: 'date', as: 'utc', utc: true },
        ],
      ),
    ).toEqual([{ date: '2021-01-01', local: '2020-12', utc: '2021-01' }]);
  }));

it('uses local time for mixed fields, datetimes, Date objects and timestamps', () =>
  inZone('America/Los_Angeles', () => {
    const instant = new Date('2021-01-01T00:00:00Z');
    expect(
      runTransforms(
        [
          { date: '2021-01-01' },
          { date: '2021-01-01T00:00' },
          { date: instant },
          { date: instant.getTime() },
        ],
        [{ timeUnit: 'yearmonthdate', field: 'date', as: 'day' }],
      ),
    ).toEqual([
      { date: '2021-01-01', day: '2020-12-31' },
      { date: '2021-01-01T00:00', day: '2021-01-01' },
      { date: instant, day: '2020-12-31' },
      { date: instant.getTime(), day: '2020-12-31' },
    ]);
  }));

it('returns null for null, missing and invalid dates', () =>
  inZone('America/Los_Angeles', () => {
    expect(
      runTransforms([{ date: null }, {}], [{ timeUnit: 'year', field: 'date', as: 'year' }]),
    ).toEqual([{ date: null, year: null }, { year: null }]);
    expect(
      runTransforms([{ date: 'bad' }], [{ timeUnit: 'year', field: 'date', as: 'year' }]),
    ).toEqual([{ date: 'bad', year: null }]);
  }));

it('ignores junk before a subsequent filter', () =>
  inZone('America/Los_Angeles', () => {
    expect(
      runTransforms(
        [{ date: '2021-01-01' }, { date: 'n/a' }],
        [
          { timeUnit: 'year', field: 'date', as: 'year_date' },
          { filter: { field: 'date', oneOf: ['2021-01-01'] } },
        ],
      ),
    ).toEqual([{ date: '2021-01-01', year_date: 2021 }]);
  }));

it.each([
  ['Date', new Date('2021-01-01T00:00:00Z')],
  ['timestamp', 1609459200000],
])('uses local time for a date-only string mixed with a %s', (_label, value) =>
  inZone('America/Los_Angeles', () => {
    expect(
      runTransforms(
        [{ date: '2021-01-01' }, { date: value }],
        [{ timeUnit: 'yearmonthdate', field: 'date', as: 'day' }],
      ),
    ).toEqual([
      { date: '2021-01-01', day: '2020-12-31' },
      { date: value, day: '2020-12-31' },
    ]);
  }));

it('agrees with the temporal axis after an encoding timeUnit and filter', () =>
  inZone('America/Los_Angeles', () => {
    // Validation samples five raw rows before transforms run.
    const rows = [
      ...Array.from({ length: 5 }, () => ({ date: '2021-01-01', value: 1 })),
      { date: 'n/a', value: 2 },
    ];
    const chart = compileChart(
      {
        mark: 'point',
        data: rows,
        transform: [{ filter: { field: 'date', oneOf: ['2021-01-01'] } }],
        encoding: {
          x: { field: 'date', type: 'temporal', axis: { tickStep: { interval: 'day', step: 1 } } },
          y: { field: 'value', type: 'quantitative' },
          color: { field: 'date', type: 'nominal', timeUnit: 'year' },
        },
      },
      { width: 640, height: 320 },
    );
    expect(chart.marks.map((mark) => mark.data)).toEqual(
      Array.from({ length: 5 }, () => ({ date: '2021-01-01', value: 1, year_date: 2021 })),
    );
    expect(chart.axes.x?.ticks.map((tick) => ({ value: tick.value, label: tick.label }))).toEqual([
      { value: new Date('2021-01-01T00:00:00Z'), label: '2021' },
    ]);
  }));
