/** Explicit week conventions: labels, period starts and rollups across zones and DST changes. */
import type { TimeUnitTransform, WeekConvention } from '@opendata-ai/openchart-core';
import { timeMonday, timeSunday, timeYear, utcMonday, utcSunday, utcYear } from 'd3-time';
import { timeFormat, utcFormat } from 'd3-time-format';
import { describe, expect, it } from 'vitest';
import { runTransforms } from '../index';

// Sydney's year starts in daylight-saving time and New York's does not.
const ZONES = ['UTC', 'America/New_York', 'Australia/Sydney'];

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

/** The number, label and start of the week holding each value. */
function weeks(values: unknown[], options: Pick<TimeUnitTransform, 'week' | 'utc'>) {
  return runTransforms(
    values.map((date) => ({ date })),
    [
      { timeUnit: 'week', field: 'date', as: 'week', ...options },
      { timeUnit: 'yearweek', field: 'date', as: 'label', ...options },
      { timeUnit: 'yearweek', field: 'date', as: 'start', output: 'start', ...options },
    ],
  ).map(({ week, label, start }) => [week, label, start]);
}

// 2020 has 53 ISO weeks. 2023 starts on a Sunday, so it has 53 Sunday weeks.
const days = ['2020-12-28', '2021-01-01', '2021-01-03', '2021-01-04', '2023-12-31'];
const expected = {
  iso: [
    [53, '2020-W53', '2020-12-28'],
    [53, '2020-W53', '2020-12-28'],
    [53, '2020-W53', '2020-12-28'],
    [1, '2021-W01', '2021-01-04'],
    [52, '2023-W52', '2023-12-25'],
  ],
  sunday: [
    [52, '2020-W52', '2020-12-27'],
    [0, '2021-W00', '2020-12-27'],
    [1, '2021-W01', '2021-01-03'],
    [1, '2021-W01', '2021-01-03'],
    [53, '2023-W53', '2023-12-31'],
  ],
} satisfies Record<WeekConvention, unknown[]>;

describe.each(ZONES)('explicit weeks in %s', (zone) => {
  it.each(['iso', 'sunday'] as const)('labels the same calendar days with %s weeks', (week) =>
    inZone(zone, () => {
      const local = days.map((day) => `${day}T23:30`);
      expect(weeks(days, { week })).toEqual(expected[week]);
      expect(weeks(days, { week, utc: true })).toEqual(expected[week]);
      expect(weeks(local, { week })).toEqual(expected[week]);
      expect(weeks(local, { week, utc: false })).toEqual(expected[week]);
      expect(weeks(local, { week, utc: true })).toEqual(expected[week]);
      expect(
        weeks(
          local.map((day) => new Date(day)),
          { week },
        ),
      ).toEqual(expected[week]);
    }));

  it.each([
    ['iso', 'label', { '2020-W53': 70, '2021-W01': 80, '2023-W52': 160 }],
    ['iso', 'start', { '2020-12-28': 70, '2021-01-04': 80, '2023-12-25': 160 }],
    ['sunday', 'label', { '2020-W52': 10, '2021-W00': 20, '2021-W01': 120, '2023-W53': 160 }],
    ['sunday', 'start', { '2020-12-27': 30, '2021-01-03': 120, '2023-12-31': 160 }],
  ] as const)('rolls revenue up into %s week %ss', (week, form, totals) =>
    inZone(zone, () => {
      const rows = runTransforms(
        days.map((date, index) => ({ date, revenue: 10 * 2 ** index })),
        [
          {
            timeUnit: 'yearweek',
            field: 'date',
            as: 'period',
            week,
            output: form === 'start' ? 'start' : 'value',
          },
          { aggregate: [{ op: 'sum', field: 'revenue', as: 'total' }], groupby: ['period'] },
        ],
      );
      expect(Object.fromEntries(rows.map((row) => [row.period, row.total]))).toEqual(totals);
    }));

  // d3's own calendar is the reference. Late and early hours sit beside both DST changes.
  it('matches d3 on every day of 1995 to 2035, in local time and in UTC', () =>
    inZone(zone, () => {
      const local: Date[] = [];
      const utc: Date[] = [];
      for (let day = 0; day < 365.25 * 41; day++) {
        const hour = day % 2 ? 0 : 23;
        local.push(new Date(1995, 0, 1 + day, hour, 30));
        utc.push(new Date(Date.UTC(1995, 0, 1 + day, hour, 30)));
      }
      const day = timeFormat('%Y-%m-%d');
      const utcDay = utcFormat('%Y-%m-%d');
      const before = (date: Date) => new Date(date.getTime() - 1);
      expect(weeks(local, { week: 'sunday', utc: false })).toEqual(
        local.map((date) => {
          const number = timeSunday.count(before(timeYear(date)), date);
          return [number, timeFormat('%Y-W%U')(date), day(timeSunday(date))];
        }),
      );
      expect(weeks(utc, { week: 'sunday', utc: true })).toEqual(
        utc.map((date) => {
          const number = utcSunday.count(before(utcYear(date)), date);
          return [number, utcFormat('%Y-W%U')(date), utcDay(utcSunday(date))];
        }),
      );
      expect(weeks(local, { week: 'iso', utc: false })).toEqual(
        local.map((date) => [
          Number(timeFormat('%V')(date)),
          timeFormat('%G-W%V')(date),
          day(timeMonday(date)),
        ]),
      );
      expect(weeks(utc, { week: 'iso', utc: true })).toEqual(
        utc.map((date) => [
          Number(utcFormat('%V')(date)),
          utcFormat('%G-W%V')(date),
          utcDay(utcMonday(date)),
        ]),
      );
    }));
});

it('takes the calendar day from the zone before choosing the week', () =>
  inZone('America/New_York', () => {
    // 21:30 on Saturday, January 2 in New York.
    const instant = ['2021-01-03T02:30:00Z'];
    expect(weeks(instant, { week: 'sunday' })).toEqual([[0, '2021-W00', '2020-12-27']]);
    expect(weeks(instant, { week: 'sunday', utc: false })).toEqual([[0, '2021-W00', '2020-12-27']]);
    expect(weeks(instant, { week: 'sunday', utc: true })).toEqual([[1, '2021-W01', '2021-01-03']]);
    // Date-only text is UTC midnight, which local time reads as the evening before.
    expect(weeks(['2021-01-03'], { week: 'sunday', utc: false })).toEqual([
      [0, '2021-W00', '2020-12-27'],
    ]);
  }));

it('changes weeks at local midnight on a daylight-saving Sunday', () =>
  inZone('America/New_York', () => {
    // Clocks go forward at 02:00 on March 14 and back at 02:00 on November 7.
    const hours = [
      '2021-03-13T23:59',
      '2021-03-14T00:00',
      '2021-03-14T03:00',
      '2021-11-06T23:59',
      '2021-11-07T00:00',
      '2021-11-07T01:30',
    ];
    expect(weeks(hours, { week: 'sunday' })).toEqual([
      [10, '2021-W10', '2021-03-07'],
      [11, '2021-W11', '2021-03-14'],
      [11, '2021-W11', '2021-03-14'],
      [44, '2021-W44', '2021-10-31'],
      [45, '2021-W45', '2021-11-07'],
      [45, '2021-W45', '2021-11-07'],
    ]);
  }));

it('keeps the local week number of a transform without a convention', () =>
  inZone('Australia/Sydney', () => {
    // The hour Sydney gains in April moves the elapsed-time count one week ahead of ISO.
    const winter = ['2021-06-01T12:00'];
    expect(weeks(winter, {})).toEqual([[23, '2021-W22', '2021-05-31']]);
    expect(weeks(winter, { week: 'iso' })).toEqual([[22, '2021-W22', '2021-05-31']]);
    expect(weeks(days, {})).toEqual(expected.iso);
  }));

it('gives null for unreadable dates under either convention', () => {
  for (const week of ['iso', 'sunday'] as const)
    expect(weeks([null, 'soon'], { week })).toEqual([
      [null, null, null],
      [null, null, null],
    ]);
});
