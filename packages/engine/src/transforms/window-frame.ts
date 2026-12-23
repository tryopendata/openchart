import type { DataRow, WindowFieldDef } from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';

type Frame = [number | null, number | null];

/** Describe the invalid frame in messages at both public boundaries. */
export function windowFrameErrorDetail(value: unknown): string {
  const seen = new WeakSet<object>();
  const received = JSON.stringify(value, (_key, item: unknown) => {
    if (typeof item === 'bigint') return `${item}n`;
    if (item !== null && typeof item === 'object') {
      if (seen.has(item)) return '[Circular]';
      seen.add(item);
    }
    return item;
  });
  return `must be [start, end] with each item an integer or null and start <= end; got ${received}`;
}

/** Check that a frame has two ordered integer or unbounded offsets. */
export function isWindowFrame(value: unknown): value is Frame {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    value.every(
      (bound) => bound === null || (typeof bound === 'number' && Number.isInteger(bound)),
    ) &&
    (value[0] === null || value[1] === null || value[0] <= value[1])
  );
}

function frameBounds(i: number, n: number, frame: Frame): [number, number] {
  return [
    Math.min(n, Math.max(0, frame[0] === null ? 0 : i + frame[0])),
    Math.max(-1, Math.min(n - 1, frame[1] === null ? n - 1 : i + frame[1])),
  ];
}

function rangeSum(tree: number[], n: number, start: number, end: number): number {
  let left = start + n;
  let right = end + n + 1;
  let sum = 0;
  while (left < right) {
    if (left % 2 === 1) sum += tree[left++];
    if (right % 2 === 1) sum += tree[--right];
    left = Math.floor(left / 2);
    right = Math.floor(right / 2);
  }
  return sum;
}

function frameSums(values: (number | undefined)[], frame: Frame): { sum: number; count: number }[] {
  const n = values.length;
  // An overflowing prefix would poison later frames; tree sums can differ from cumsum in the last bits.
  const tree = new Array<number>(2 * n).fill(0);
  const counts = [0];
  for (const [i, value] of values.entries()) {
    tree[n + i] = value ?? 0;
    counts.push(counts[i] + (value === undefined ? 0 : 1));
  }
  for (let i = n - 1; i > 0; i--) tree[i] = tree[2 * i] + tree[2 * i + 1];
  return values.map((_, i) => {
    const [start, end] = frameBounds(i, n, frame);
    if (start > end) return { sum: 0, count: 0 };
    return { sum: rangeSum(tree, n, start, end), count: counts[end + 1] - counts[start] };
  });
}

function frameExtremes(
  values: (number | undefined)[],
  frame: Frame,
  op: 'min' | 'max',
): (number | null)[] {
  const deque: number[] = [];
  let head = 0;
  let added = -1;
  return values.map((_, i) => {
    const [start, end] = frameBounds(i, values.length, frame);
    if (start > end) return null;
    while (added < end) {
      const value = values[++added];
      if (value === undefined) continue;
      while (
        deque.length > head &&
        (op === 'min'
          ? values[deque[deque.length - 1]]! >= value
          : values[deque[deque.length - 1]]! <= value)
      )
        deque.pop();
      deque.push(added);
    }
    while (head < deque.length && deque[head] < start) head++;
    return head < deque.length ? values[deque[head]]! : null;
  });
}

/**
 * Aggregate rows already sorted within a partition. An empty frame, or one with
 * no numeric values, yields zero for sum and null for mean, min and max;
 * count yields the number of rows in the frame, including nonnumeric rows.
 *
 * @param nullSum - Whether a sum without numeric values is null instead of zero.
 */
export function frameAggregate(
  rows: DataRow[],
  def: WindowFieldDef,
  frame: Frame,
  nullSum = false,
): (number | null)[] {
  if (def.op === 'count')
    return rows.map((_, i) => {
      const [start, end] = frameBounds(i, rows.length, frame);
      return Math.max(0, end - start + 1);
    });
  const values = rows.map((row) => finiteNumber(row[def.field]));
  if (def.op === 'min' || def.op === 'max') return frameExtremes(values, frame, def.op);
  return frameSums(values, frame).map(({ sum, count }) => {
    if (count === 0) return def.op === 'sum' && !nullSum ? 0 : null;
    return finiteNumber(def.op === 'sum' ? sum : sum / count) ?? null;
  });
}
