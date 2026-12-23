/** Name the distinct measures that layers place on one axis. */
import type { ChartSpec, EncodingChannel, Transform } from '@opendata-ai/openchart-core';

/** Operations whose result is not in the units of the field they read. */
const OTHER_UNITS: ReadonlySet<string> = new Set([
  'count',
  'distinct',
  'variance',
  'rank',
  'pct_change',
]);

/** The data field behind a column, so a mean and the values it averages count as one measure. */
function sourceMeasure(field: string, transforms: Transform[] = []): string {
  return transforms.reduceRight((name, step) => {
    const steps =
      'aggregate' in step
        ? step.aggregate
        : 'joinaggregate' in step
          ? step.joinaggregate
          : 'window' in step
            ? step.window
            : [];
    const made = steps.find(({ as }) => as === name);
    return made && !OTHER_UNITS.has(made.op) ? made.field : name;
  }, field);
}

function measure(channel: EncodingChannel, transforms?: Transform[]): string {
  const { field, aggregate } = channel;
  if (aggregate && (!field || OTHER_UNITS.has(aggregate)))
    return field ? `${aggregate} of ${field}` : aggregate;
  return sourceMeasure(field, transforms);
}

/**
 * The measures `leaves` draw on one axis. An interval isn't counted, nor are marks that repeat one
 * of its ends: it usually surrounds another layer's value, and nothing in the spec tells that
 * apart from an unrelated range.
 */
export function layerMeasures(
  leaves: Pick<ChartSpec, 'encoding' | 'transform'>[],
  axis: 'x' | 'y',
): string[] {
  const ends = new Set<string>();
  const measures = new Set<string>();
  for (const { encoding, transform } of leaves) {
    const start = encoding[axis];
    const end = encoding[axis === 'x' ? 'x2' : 'y2'];
    if (!start) continue;
    if (end && 'field' in end)
      for (const { field } of [start, end]) ends.add(sourceMeasure(field, transform));
    else measures.add(measure(start, transform));
  }
  return [...measures].filter((name) => !ends.has(name));
}
