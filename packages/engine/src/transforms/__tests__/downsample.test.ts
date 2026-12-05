import { describe, expect, it } from 'vitest';
import { runDownsample, runTransforms } from '../index';

const transform = { downsample: { points: 5, x: 'x', y: 'y' } };
const tenRows = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
  { x: 2, y: 4 },
  { x: 3, y: 2 },
  { x: 4, y: 8 },
  { x: 5, y: 3 },
  { x: 6, y: 7 },
  { x: 7, y: 1 },
  { x: 8, y: 2 },
  { x: 9, y: 0 },
];

describe('downsample', () => {
  it('matches the hand-calculated ten-row LTTB fixture', () => {
    // Width 8/3: buckets [1,2], [3,4,5], [6,7,8]. Next averages:
    // (4,13/3), (7,10/3), (9,0). Twice-areas respectively:
    // [1/3,22/3], [28/3,64/3,3], [11,11,2]. Strict ties pick x=6.
    const expected = [
      { x: 0, y: 0 },
      { x: 2, y: 4 },
      { x: 4, y: 8 },
      { x: 6, y: 7 },
      { x: 9, y: 0 },
    ];
    expect(runTransforms(tenRows, [transform])).toEqual(expected);
    expect(runDownsample(tenRows, transform)).toEqual(expected);
    expect(tenRows).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 4 },
      { x: 3, y: 2 },
      { x: 4, y: 8 },
      { x: 5, y: 3 },
      { x: 6, y: 7 },
      { x: 7, y: 1 },
      { x: 8, y: 2 },
      { x: 9, y: 0 },
    ]);
  });

  it('keeps a single spike with three points and returns input order', () => {
    const rows = [
      { x: 4, y: 0, id: 'end' },
      { x: 2, y: 100, id: 'spike' },
      { x: 1, y: 0 },
      { x: 0, y: 0, id: 'start' },
      { x: 3, y: 0 },
    ];
    const spec = { downsample: { points: 3, x: 'x', y: 'y' } };
    expect(runDownsample(rows, spec)).toEqual([
      { x: 4, y: 0, id: 'end' },
      { x: 2, y: 100, id: 'spike' },
      { x: 0, y: 0, id: 'start' },
    ]);
  });

  it('unions picks from every y series, including a spike only in the second', () => {
    const rows = [
      { x: 0, a: 0, b: 0 },
      { x: 1, a: 0, b: 0 },
      { x: 2, a: 0, b: 100 },
      { x: 3, a: 0, b: 0 },
      { x: 4, a: 0, b: 0 },
    ];
    expect(runDownsample(rows, { downsample: { points: 3, x: 'x', y: ['a', 'b'] } })).toEqual([
      { x: 0, a: 0, b: 0 },
      { x: 1, a: 0, b: 0 },
      { x: 2, a: 0, b: 100 },
      { x: 4, a: 0, b: 0 },
    ]);
  });

  it('samples groups independently using typed composite group keys', () => {
    const rows = [
      { x: 0, y: 0, group: 1 },
      { x: 0, y: 0, group: '1' },
      { x: 1, y: 50, group: 1 },
      { x: 1, y: 0, group: '1' },
      { x: 2, y: 0, group: 1 },
      { x: 2, y: -50, group: '1' },
      { x: 3, y: 0, group: 1 },
      { x: 3, y: 0, group: '1' },
    ];
    expect(
      runDownsample(rows, { downsample: { points: 3, x: 'x', y: 'y', groupby: ['group'] } }),
    ).toEqual([
      { x: 0, y: 0, group: 1 },
      { x: 0, y: 0, group: '1' },
      { x: 1, y: 50, group: 1 },
      { x: 2, y: -50, group: '1' },
      { x: 3, y: 0, group: 1 },
      { x: 3, y: 0, group: '1' },
    ]);
  });

  it('passes unreadable x or all-unreadable y through in addition to the picks', () => {
    const rows = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: null, y: 99 },
      { y: 99 },
      { x: 2, y: 0 },
      { x: 'bad', y: 10 },
      { x: Infinity, y: 10 },
      { x: 3, y: 0 },
      { x: 4, y: null },
      { x: 5, y: '' },
      { x: 6, y: true },
      { x: 7, y: Infinity },
      { x: 8, y: 'bad' },
      { x: 9, y: 0 },
    ];
    expect(runDownsample(rows, { downsample: { points: 3, x: 'x', y: 'y' } })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: null, y: 99 },
      { y: 99 },
      { x: 'bad', y: 10 },
      { x: Infinity, y: 10 },
      { x: 4, y: null },
      { x: 5, y: '' },
      { x: 6, y: true },
      { x: 7, y: Infinity },
      { x: 8, y: 'bad' },
      { x: 9, y: 0 },
    ]);
  });

  it('uses per-series candidate sets when another y is missing', () => {
    const rows = [
      { x: 0, a: 0, b: null },
      { x: 1, a: 0, b: null },
      { x: 2, a: 0, b: 9 },
      { x: 3, a: 0, b: null },
      { x: 4, a: 0, b: null },
    ];
    expect(runDownsample(rows, { downsample: { points: 3, x: 'x', y: ['a', 'b'] } })).toEqual([
      { x: 0, a: 0, b: null },
      { x: 1, a: 0, b: null },
      { x: 2, a: 0, b: 9 },
      { x: 4, a: 0, b: null },
    ]);
  });

  it('sorts numeric text numerically and keeps the earlier input candidate on x and area ties', () => {
    const rows = [
      { x: '10', y: '0', id: 'last' },
      { x: '-2', y: '0', id: 'first tie' },
      { x: '-2', y: '0', id: 'second tie' },
      { x: '-3', y: '0', id: 'start' },
      { x: '0', y: '0', id: 'zero' },
      { x: '3', y: '0', id: 'middle' },
    ];
    expect(runDownsample(rows, { downsample: { points: 3, x: 'x', y: 'y', groupby: [] } })).toEqual(
      [
        { x: '10', y: '0', id: 'last' },
        { x: '-2', y: '0', id: 'first tie' },
        { x: '-3', y: '0', id: 'start' },
      ],
    );
  });

  it.each([
    'UTC',
    'America/New_York',
    'Asia/Tokyo',
  ])('keeps numeric-text endpoints and the negative-x spike in %s', (zone) => {
    const previous = process.env.TZ;
    try {
      process.env.TZ = zone;
      const rows = [
        { x: '-3', y: 0 },
        { x: '-2', y: 0 },
        { x: '-1', y: 50 },
        { x: '0', y: 0 },
        { x: '1', y: 0 },
        { x: '2', y: 0 },
      ];
      expect(runTransforms(rows, [{ downsample: { points: 3, x: 'x', y: 'y' } }])).toEqual([
        { x: '-3', y: 0 },
        { x: '-1', y: 50 },
        { x: '2', y: 0 },
      ]);
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });

  it('reads date x values as instants and offset-less datetimes as UTC', () => {
    const rows = [
      { x: '2020-01-01T00:00Z', y: 0 },
      { x: '2019-12-31T20:00-05:00', y: 0 },
      { x: '2020-01-01T02:00', y: 100 },
      { x: new Date('2020-01-01T03:00Z'), y: 0 },
      { x: '2020-01-01T04:00Z', y: 0 },
    ];
    const previous = process.env.TZ;
    try {
      process.env.TZ = 'America/New_York';
      expect(runDownsample(rows, { downsample: { points: 3, x: 'x', y: 'y' } })).toEqual([
        { x: '2020-01-01T00:00Z', y: 0 },
        { x: '2020-01-01T02:00', y: 100 },
        { x: '2020-01-01T04:00Z', y: 0 },
      ]);
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });

  it.each([3, 20])('keeps all rows at or below the points limit %s', (points) => {
    const rows = [
      { x: 2, y: 9 },
      { x: 0, y: 8 },
      { x: 1, y: 7 },
    ];
    expect(runDownsample(rows, { downsample: { points, x: 'x', y: 'y' } })).toEqual([
      { x: 2, y: 9 },
      { x: 0, y: 8 },
      { x: 1, y: 7 },
    ]);
  });

  it('handles empty input', () => expect(runDownsample([], transform)).toEqual([]));

  it.each([
    ['points', 2, 'must be an integer of at least 3'],
    ['points', 3.5, 'must be an integer of at least 3'],
    ['points', '3', 'must be an integer of at least 3'],
    ['points', null, 'must be an integer of at least 3'],
    ['x', '', 'must be a non-empty string'],
    ['x', '  ', 'must be a non-empty string'],
    ['x', 1, 'must be a non-empty string'],
    ['y', '', 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', [], 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', ['y', ''], 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', ['y', 2], 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['y', null, 'must be a non-empty string or a non-empty array of non-empty strings'],
    ['groupby', 'group', 'must be an array of strings'],
    ['groupby', [1], 'must be an array of strings'],
    ['groupby', null, 'must be an array of strings'],
  ])('rejects invalid %s = %j even on empty input', (field, value, sentence) => {
    const spec = JSON.parse(
      JSON.stringify({ downsample: { points: 3, x: 'x', y: 'y', [field]: value } }),
    );
    expect(() => runDownsample([], spec)).toThrow(
      new TypeError(`Spec error: downsample.${field} ${sentence}`),
    );
  });
});
