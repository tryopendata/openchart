/** Resolve exact scale limits and check for visible line geometry. */
import type { DataRow, SequenceResult, SequenceViewSpec } from '@opendata-ai/openchart-core';
import { buildLinePath } from '../charts/line/curves';
import { groupByField, sortByField } from '../charts/utils';
import { finiteNumber } from '../data/finite-number';
import { flattenLinePath } from '../geo/line-geometry';
import { computeScales } from '../layout/scales';
import { failure, success } from './diagnostics';
import type { Selection, SequenceContext, SequenceDomains, SequenceFields } from './types';

type Pair = [number, number];
const xPath = 'encoding.x.scale.domain';
const yPath = 'encoding.y.scale.domain';
const paddingFraction = 0.05;

function increasing(pair: unknown): pair is Pair {
  return (
    Array.isArray(pair) &&
    pair.length === 2 &&
    pair.every(Number.isFinite) &&
    pair[0] < pair[1] &&
    Number.isFinite(pair[1] - pair[0])
  );
}

// JavaScript normalizes some impossible dates into the next month. Check
// the written calendar day before applying the timestamp's offset.
function isoTime(value: unknown): number {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(value)
  )
    return NaN;
  const date = value.slice(0, 10);
  const midnight = new Date(date);
  if (!Number.isFinite(+midnight) || midnight.toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(value);
}

function xDomain(context: SequenceContext, view: SequenceViewSpec): SequenceResult<Pair> {
  const dates = view.encoding?.x?.scale.domain;
  if (dates === undefined) return success(context.base.domains.x);
  const bounds = Array.isArray(dates) && dates.length === 2 && dates.map(isoTime);
  if (increasing(bounds)) return success(bounds);
  return failure(
    'invalid-domain',
    xPath,
    'The time window needs two increasing ISO dates.',
    'Provide a valid start and a later end, such as 2024-03-01 and 2024-06-01.',
  );
}

function observation(row: DataRow, fields: SequenceFields): Pair | undefined {
  const date = row[fields.x];
  if (date == null) return undefined;
  const x = date instanceof Date ? +date : Date.parse(String(date));
  const y = finiteNumber(row[fields.y]);
  return Number.isFinite(x) && y !== undefined ? [x, y] : undefined;
}

function fitExtent(context: SequenceContext, rows: DataRow[]): Pair | undefined {
  const [start, end] = context.base.domains.x;
  let low = Infinity;
  let high = -Infinity;
  for (const row of rows) {
    const point = observation(row, context.fields);
    if (!point || point[0] < start || point[0] > end) continue;
    low = Math.min(low, point[1]);
    high = Math.max(high, point[1]);
  }
  if (low === Infinity) return undefined;
  const padding =
    low === high ? Math.max(1, Math.abs(low) * paddingFraction) : (high - low) * paddingFraction;
  return [low - padding, high + padding];
}

function yDomain(context: SequenceContext, selection: Selection, view: SequenceViewSpec) {
  const scale = view.encoding?.y?.scale;
  if (!scale) return context.base.domains.y;
  if (scale.domain !== 'filtered') return scale.domain;
  const extent = fitExtent(context, selection.rows);
  if (!extent || !increasing(extent)) return extent;

  // Let the chart's linear scale apply zero and nice to the padded ends.
  // Only these two flags carry over. Authored limits belong to the base.
  const { chartSpec } = context.prepared;
  const authored = chartSpec.encoding.y?.scale;
  const zero = scale.zero ?? authored?.zero ?? false;
  const nice = scale.nice ?? authored?.nice ?? false;
  if (!zero && !nice) return extent;
  const field = context.fields.y;
  const y = { field, type: 'quantitative' as const, scale: { zero, nice } };
  const scales = computeScales(
    { ...chartSpec, encoding: { y } },
    context.base.plotClip,
    extent.map((v) => ({ [field]: v })),
  );
  return scales.y!.scale.domain() as Pair;
}

// Clip the segment's parameter interval to both axes. Separate overlaps
// with x and y can happen at different points and miss the window entirely.
function intersects(from: Pair, to: Pair, domains: SequenceDomains): boolean {
  let enter = 0;
  let leave = 1;
  for (const axis of [0, 1] as const) {
    const [lo, hi] = axis === 0 ? domains.x : domains.y;
    const delta = to[axis] - from[axis];
    if (delta === 0) {
      if (from[axis] < lo || from[axis] > hi) return false;
      continue;
    }
    const a = (lo - from[axis]) / delta;
    const b = (hi - from[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
    if (enter > leave) return false;
  }
  return true;
}

function drawable(context: SequenceContext, rows: DataRow[], domains: SequenceDomains): boolean {
  const { fields, base, prepared } = context;
  const { width, height } = base.plotClip;
  const bounds: SequenceDomains = { x: [0, width], y: [0, height] };
  const groups = groupByField(rows, fields.color);
  for (const group of groups.values()) {
    const segment: { x: number; y: number }[] = [];
    const crosses = () => {
      if (segment.length < 2) return false;
      const path = buildLinePath(segment, prepared.chartSpec.markDef.interpolate);
      return flattenLinePath(path).some((points) =>
        points.some((point, i) => {
          if (!i) return false;
          const prev = points[i - 1];
          return intersects([prev.x, prev.y], [point.x, point.y], bounds);
        }),
      );
    };
    for (const row of sortByField(group, fields.x)) {
      const point = observation(row, fields);
      if (!point) {
        if (crosses()) return true;
        segment.length = 0;
        continue;
      }
      if (intersects(point, point, domains)) return true;
      // Check crossings at the requested pixel scale using the same interpolator
      // as the renderer. A step or spline can miss a window its chord crosses.
      segment.push({
        x: width * ((point[0] - domains.x[0]) / (domains.x[1] - domains.x[0])),
        y: height * ((point[1] - domains.y[0]) / (domains.y[1] - domains.y[0])),
      });
    }
    if (crosses()) return true;
  }
  return false;
}

/** Resolve a destination against the original axes, fitting before any horizontal zoom. */
export function resolveDomains(
  context: SequenceContext,
  selection: Selection,
  view: SequenceViewSpec,
): SequenceResult<SequenceDomains> {
  const time = xDomain(context, view);
  if (!time.ok) return time;
  const x = time.value;
  const y = yDomain(context, selection, view);
  if (y === undefined) {
    return failure(
      'empty-fit',
      yPath,
      'No finite selected values fall inside the base time range.',
      'Select another series or widen the base time range.',
    );
  }
  if (!increasing(y)) {
    return failure(
      'invalid-domain',
      yPath,
      'The y limits must increase and have a finite span.',
      'Provide two increasing finite values or rescale the observations.',
    );
  }
  if (!drawable(context, selection.rows, { x, y })) {
    return failure(
      'empty-window',
      view.encoding?.x ? xPath : view.encoding?.y ? yPath : 'transform[0].filter',
      'No selected points or lines intersect the window.',
      'Widen the limits or select a series that crosses the window.',
    );
  }
  return success({ x, y });
}
