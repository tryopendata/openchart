import { describe, expect, it } from 'vitest';
import { runWindow } from '../window';

const ops = [
  { op: 'mean', field: 'v', as: 'mean' },
  { op: 'sum', field: 'v', as: 'sum' },
  { op: 'min', field: 'v', as: 'min' },
  { op: 'max', field: 'v', as: 'max' },
  { op: 'count', field: 'v', as: 'count' },
] as const;
const window = [...ops];
const sort = [{ field: 'i' }];

describe('window frames', () => {
  it('defaults to the partition start through the current row', () => {
    expect(
      runWindow(
        [
          { i: 1, v: 2 },
          { i: 2, v: 4 },
        ],
        { window, sort },
      ),
    ).toEqual([
      { i: 1, v: 2, mean: 2, sum: 2, min: 2, max: 2, count: 1 },
      { i: 2, v: 4, mean: 3, sum: 6, min: 2, max: 4, count: 2 },
    ]);
  });
  it('clamps a rolling frame and divides by the available numeric rows', () => {
    expect(
      runWindow(
        [
          { i: 2, v: 6 },
          { i: 1, v: 2 },
        ],
        { window, sort, frame: [-11, 0] },
      ),
    ).toEqual([
      { i: 2, v: 6, mean: 4, sum: 8, min: 2, max: 6, count: 2 },
      { i: 1, v: 2, mean: 2, sum: 2, min: 2, max: 2, count: 1 },
    ]);
  });
  it('counts all rows and returns zero sum for frames without finite numbers', () => {
    expect(
      runWindow(
        [
          { i: 1, v: null },
          { i: 2, v: ' 4 ' },
          { i: 3, v: '' },
        ],
        { window, sort, frame: [0, 0] },
      ),
    ).toEqual([
      { i: 1, v: null, mean: null, sum: 0, min: null, max: null, count: 1 },
      { i: 2, v: ' 4 ', mean: 4, sum: 4, min: 4, max: 4, count: 1 },
      { i: 3, v: '', mean: null, sum: 0, min: null, max: null, count: 1 },
    ]);
  });
  it('uses centred frames independently within each partition', () => {
    expect(
      runWindow(
        [
          { g: 'a', i: 1, v: 5 },
          { g: 'b', i: 1, v: 9 },
          { g: 'a', i: 2, v: 1 },
          { g: 'a', i: 3, v: 3 },
          { g: 'a', i: 4, v: 7 },
        ],
        { window, sort, groupby: ['g'], frame: [-1, 1] },
      ),
    ).toEqual([
      { g: 'a', i: 1, v: 5, mean: 3, sum: 6, min: 1, max: 5, count: 2 },
      { g: 'b', i: 1, v: 9, mean: 9, sum: 9, min: 9, max: 9, count: 1 },
      { g: 'a', i: 2, v: 1, mean: 3, sum: 9, min: 1, max: 5, count: 3 },
      { g: 'a', i: 3, v: 3, mean: 11 / 3, sum: 11, min: 1, max: 7, count: 3 },
      { g: 'a', i: 4, v: 7, mean: 5, sum: 10, min: 3, max: 7, count: 2 },
    ]);
  });
  it('supports whole partitions and frames beyond an edge', () => {
    expect(
      runWindow(
        [
          { i: 1, v: 2 },
          { i: 2, v: 8 },
        ],
        { window, sort, frame: [null, null] },
      ),
    ).toEqual([
      { i: 1, v: 2, mean: 5, sum: 10, min: 2, max: 8, count: 2 },
      { i: 2, v: 8, mean: 5, sum: 10, min: 2, max: 8, count: 2 },
    ]);
    expect(runWindow([{ i: 1, v: 2 }], { window, sort, frame: [1, 2] })).toEqual([
      { i: 1, v: 2, mean: null, sum: 0, min: null, max: null, count: 0 },
    ]);
    expect(runWindow([], { window, sort })).toEqual([]);
  });
  it('returns zero for an empty numeric frame even after an overflowing prefix', () => {
    expect(
      runWindow(
        [
          { i: 1, v: Number.MAX_VALUE },
          { i: 2, v: Number.MAX_VALUE },
          { i: 3, v: null },
        ],
        { window: [{ op: 'sum', field: 'v', as: 'sum' }], sort, frame: [0, 0] },
      ),
    ).toEqual([
      { i: 1, v: Number.MAX_VALUE, sum: Number.MAX_VALUE },
      { i: 2, v: Number.MAX_VALUE, sum: Number.MAX_VALUE },
      { i: 3, v: null, sum: 0 },
    ]);
  });
  it.each([
    { values: [Number.MAX_VALUE, Number.MAX_VALUE], expected: [null, null] },
    {
      values: [Number.MAX_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE, -Number.MAX_VALUE],
      expected: [null, null, null, null],
    },
  ])('returns null for non-finite sums and means of $values', ({ values, expected }) => {
    const rows = values.map((v, i) => ({ i, v }));
    expect(
      runWindow(rows, {
        window: [
          { op: 'sum', field: 'v', as: 'sum' },
          { op: 'mean', field: 'v', as: 'mean' },
        ],
        sort,
        frame: [null, null],
      }),
    ).toEqual(rows.map((row, i) => ({ ...row, sum: expected[i], mean: expected[i] })));
  });
  it('reports a cyclic frame without losing the frame error', () => {
    const frame: unknown[] = [];
    frame.push(frame);
    const transform = { window, sort, frame: [0, 0] };
    Reflect.set(transform, 'frame', frame);
    expect(() => runWindow([{ i: 1 }], transform)).toThrow(
      new TypeError(
        'Window frame must be [start, end] with each item an integer or null and start <= end; got ["[Circular]"]',
      ),
    );
  });
  it('reports a non-JSON frame without losing the frame error', () => {
    const transform = { window, sort, frame: [0, 0] };
    Reflect.set(transform, 'frame', [1n, 0]);
    expect(() => runWindow([{ i: 1 }], transform)).toThrow(
      new TypeError(
        'Window frame must be [start, end] with each item an integer or null and start <= end; got ["1n",0]',
      ),
    );
  });
  it.each([
    { frame: null },
    { frame: [] },
    { frame: [0] },
    { frame: [0, 1, 2] },
    { frame: [0.5, 1] },
    { frame: ['0', 1] },
    { frame: [2, 1] },
  ])('rejects invalid frame $frame', ({ frame }) => {
    expect(() =>
      runWindow([{ i: 1 }], { window, sort, frame: JSON.parse(JSON.stringify(frame)) }),
    ).toThrow(
      new TypeError(
        `Window frame must be [start, end] with each item an integer or null and start <= end; got ${JSON.stringify(frame)}`,
      ),
    );
  });
});
