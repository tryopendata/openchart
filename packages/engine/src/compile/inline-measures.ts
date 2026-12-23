/** Lower positional summaries and matching tooltips to a single aggregate transform. */
import type {
  AggregateOp,
  AggregateTransform,
  Encoding,
  Transform,
} from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import { allocateField } from '../compiler/generated-fields';
import { measureGroups } from '../compiler/measure-fields';

type Input = Record<string, unknown>;

// An empty visible title still needs a meaningful header in the accessible table.
const TABLE_TITLE = Symbol('aggregate-table-title');

/** Resolve suppressed measure titles without exposing a generated field name. */
export function tableEncoding(encoding: Encoding): Encoding {
  let result = encoding;
  for (const axis of ['x', 'y'] as const) {
    const channel = encoding[axis];
    if (channel && TABLE_TITLE in channel && typeof channel[TABLE_TITLE] === 'string')
      result = { ...result, [axis]: { ...channel, title: channel[TABLE_TITLE] } };
  }
  return result;
}

/** Words for the ops whose spelling is not a readable label. */
function measureName(op: string): string {
  switch (op) {
    // Same statistics as variance and stdev, so rewriting a spec keeps its titles.
    case 'variancep':
      return 'Variance';
    case 'stdevp':
      return 'Stdev';
    case 'sampleVariance':
      return 'Sample variance';
    case 'sampleStdev':
      return 'Sample stdev';
    default:
      return `${op[0].toUpperCase()}${op.slice(1)}`;
  }
}

function outputChannel(channel: Input, field: string): Input {
  const { aggregate, ...rest } = channel;
  const label =
    channel.field === undefined ? 'Count' : `${measureName(String(aggregate))} of ${channel.field}`;
  const axisTitle = isRecord(channel.axis) ? channel.axis.title : undefined;
  const title = channel.title ?? axisTitle ?? label;
  return {
    ...rest,
    field,
    type: 'quantitative',
    title,
    ...(title === '' && { [TABLE_TITLE]: label }),
  };
}

/** Append one aggregate after authored transforms, bins and time units, before normalization. */
export function expandInlineMeasures(spec: Input, reserved: Set<string>): Input {
  const encoding: Input = { ...(spec.encoding as Input) };
  const aggregate: AggregateTransform['aggregate'] = [];
  const outputs = new Map<string, string>();
  const key = (channel: Input) => JSON.stringify([channel.aggregate, channel.field]);

  for (const axis of ['x', 'y']) {
    const channel = encoding[axis];
    if (!isRecord(channel) || !channel.aggregate) continue;
    let output = outputs.get(key(channel));
    if (!output) {
      const op = channel.aggregate as AggregateOp;
      const preferred = op === 'count' ? '__count' : `__${op}_${channel.field}`;
      output = allocateField(reserved, preferred);
      outputs.set(key(channel), output);
      // Count ignores its input. Keep the historical transform shape for fieldless count.
      aggregate.push({ op, field: (channel.field as string | undefined) ?? output, as: output });
    }
    encoding[axis] = outputChannel(channel, output);
  }
  if (!aggregate.length) return spec;

  function rewriteTooltip(channel: unknown): unknown {
    if (!isRecord(channel) || !channel.aggregate) return channel;
    const output = outputs.get(key(channel));
    return output ? outputChannel(channel, output) : channel;
  }
  if (encoding.tooltip !== undefined) {
    encoding.tooltip = Array.isArray(encoding.tooltip)
      ? encoding.tooltip.map(rewriteTooltip)
      : rewriteTooltip(encoding.tooltip);
  }
  const step: AggregateTransform = { aggregate, groupby: [...measureGroups(spec)] };
  return { ...spec, encoding, transform: [...((spec.transform ?? []) as Transform[]), step] };
}
