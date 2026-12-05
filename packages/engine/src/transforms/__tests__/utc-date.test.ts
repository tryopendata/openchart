import { describe, expect, it } from 'vitest';
import { readUtcDate } from '../utc-date';

const zones = ['UTC', 'America/New_York', 'Asia/Tokyo'];

describe.each(zones)('readUtcDate in %s', (zone) => {
  it.each([
    ['2020', '2020-01-01T00:00:00.000Z'],
    ['2020-03', '2020-03-01T00:00:00.000Z'],
    ['2020-03-01', '2020-03-01T00:00:00.000Z'],
    ['2020-03-01T10:15', '2020-03-01T10:15:00.000Z'],
    ['2020-03-01T10:15:30.5', '2020-03-01T10:15:30.500Z'],
    ['2020-03-01T10:15:30Z', '2020-03-01T10:15:30.000Z'],
    ['2020-03-01T10:15:30+02:00', '2020-03-01T08:15:30.000Z'],
    ['2020-03-01T10:15:30-02:00', '2020-03-01T12:15:30.000Z'],
    [0, '1970-01-01T00:00:00.000Z'],
    [new Date('2020-03-01T10:15:00Z'), '2020-03-01T10:15:00.000Z'],
    ['March 1, 2020 10:15 GMT', '2020-03-01T10:15:00.000Z'],
  ])('reads %s as the same instant', (value, expected) => {
    const previous = process.env.TZ;
    try {
      process.env.TZ = zone;
      expect(readUtcDate(value)?.toISOString()).toBe(expected);
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });
});

it.each([
  null,
  undefined,
  '',
  'not-a-date',
  '2020-13-01',
  NaN,
  Infinity,
  new Date(NaN),
  true,
  {},
  [],
])('returns null for unreadable input %s', (value) => expect(readUtcDate(value)).toBeNull());
