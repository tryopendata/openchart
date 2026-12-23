/** Resolve omitted encoding types before checking mark and axis compatibility. */
import {
  type FieldType,
  jsonPointer,
  type MarkType,
  type TimeUnit,
  type TimeUnitParams,
} from '@opendata-ai/openchart-core';
import { type Columns, timeUnitType } from '../../transforms/columns';
import { timeUnitParams } from '../../transforms/timeunit';
import type { ValidationError } from '../types';

type Input = Record<string, unknown>;
type Channels = Record<string, Input | undefined>;

function channelType(channel: Input, columns: Columns, bound: boolean): FieldType | undefined {
  if (channel.aggregate) return 'quantitative';
  if (typeof channel.field !== 'string') return;
  const column = columns.get(channel.field);
  if (!column) return;
  if (channel.timeUnit) {
    const { unit, output } = timeUnitParams(channel.timeUnit as TimeUnit | TimeUnitParams);
    return timeUnitType(unit, output);
  }
  if (channel.bin || (bound && column.sample?.length === 0)) return 'quantitative';
  return column.type;
}

function resolveChannel(channel: unknown, columns: Columns, bound = false) {
  if (!channel || typeof channel !== 'object' || Array.isArray(channel)) return channel;
  const input = channel as Input;
  if (input.type !== undefined) return input;
  const type = channelType(input, columns, bound);
  return type ? { ...input, type } : input;
}

/** Keep authored channels untouched, including explicit types and non-field encodings. */
export function resolveChannelTypes(encoding: Input, columns: Columns, mark: MarkType): Channels {
  const resolved = { ...encoding };
  for (const [key, channel] of Object.entries(encoding)) {
    if (key === 'order') continue;
    if (key === 'tooltip' && Array.isArray(channel)) {
      resolved[key] = channel.map((entry) => resolveChannel(entry, columns));
      continue;
    }
    // Null-only whisker bounds describe incomplete intervals, not categorical axes.
    const bound =
      mark === 'errorbar' &&
      (key === 'x2' ||
        key === 'y2' ||
        (key === 'x' && !!encoding.x2) ||
        (key === 'y' && !!encoding.y2));
    resolved[key] = resolveChannel(channel, columns, bound);
  }
  return resolved as Channels;
}

function mismatch(path: string, message: string, suggestion: string): ValidationError {
  return { code: 'ENCODING_MISMATCH', path, message, suggestion };
}

function intervalError(encoding: Channels, binned: boolean): ValidationError | undefined {
  const { x, x2, y2 } = encoding;
  const endpoint = y2 ? 'y2' : x2 && (!binned || x?.bin) ? 'x2' : undefined;
  if (endpoint) {
    return mismatch(
      `/encoding/${endpoint}`,
      'A bar cannot render this extra interval endpoint.',
      'Use mark: { type: "range", style: "bar" } with a category and one pair of quantitative endpoints, or remove the extra endpoint.',
    );
  }
}

/** Match the supported bar renderers, including the x/x2 histogram shape. */
export function validateBarPositions(
  mark: unknown,
  encoding: Channels,
  errors: ValidationError[],
): void {
  const { x, y, x2 } = encoding;
  if (!x?.type || !y?.type) return;
  // The measure validator points at the incompatible authored type.
  if ((x.aggregate && x.type !== 'quantitative') || (y.aggregate && y.type !== 'quantitative'))
    return;
  for (const [axis, channel] of [
    ['x', x],
    ['y', y],
  ] as const) {
    const scale = channel.scale as Input | undefined;
    const kind = scale?.type;
    if (typeof kind !== 'string') continue;
    const allowed =
      channel.type === 'quantitative'
        ? ['linear', 'log', 'pow', 'sqrt', 'symlog']
        : channel.type === 'temporal'
          ? ['time', 'utc']
          : ['band', 'ordinal'];
    if (!allowed.includes(kind)) {
      errors.push(
        mismatch(
          jsonPointer('encoding', axis, 'scale', 'type'),
          `The ${kind} scale cannot draw a ${channel.type} bar position.`,
          `Use ${allowed.join(' or ')} or omit scale.type.`,
        ),
      );
      return;
    }
  }
  const xValue = x.type === 'quantitative';
  const yValue = y.type === 'quantitative';
  if (x.bin && xValue && !yValue) {
    errors.push(
      mismatch(
        '/encoding/x/bin',
        'Binning a quantitative x creates two interval edges.',
        'Use a quantitative y for a histogram, or remove bin.',
      ),
    );
    return;
  }
  const binned = xValue && yValue && !!(x2 || x.bin);
  const interval = intervalError(encoding, binned);
  if (interval) {
    errors.push(interval);
    return;
  }
  if (!binned && xValue === yValue) {
    errors.push(
      mismatch(
        '/encoding',
        'A bar needs one quantitative value and one category or date.',
        'Map a number to one axis and a nominal, ordinal or temporal field to the other. For a histogram, bin x.',
      ),
    );
    return;
  }
  if (!mark || typeof mark !== 'object') return;
  const orientation = yValue ? 'vertical' : 'horizontal';
  if ('orient' in mark && mark.orient !== undefined && mark.orient !== orientation) {
    errors.push(
      mismatch(
        '/mark/orient',
        `These channels draw a ${orientation} bar.`,
        `Use orient: "${orientation}" or swap the x and y channels.`,
      ),
    );
  }
}

/** Only temporal bar positions consume an authored calendar or millisecond interval. */
export function validateIntervals(
  markType: MarkType,
  encoding: Channels,
  errors: ValidationError[],
): void {
  for (const [name, raw] of Object.entries(encoding)) {
    if (!raw || typeof raw !== 'object' || !('interval' in raw)) continue;
    const channel = raw as Record<string, unknown>;
    const interval = channel.interval;
    if (interval === undefined) continue;
    const validValue =
      typeof interval === 'number'
        ? Number.isFinite(interval) && interval > 0
        : typeof interval === 'string' &&
          ['day', 'week', 'month', 'quarter', 'year'].includes(interval);
    if (
      !validValue ||
      // Only bar marks size columns from the interval; rect cells and
      // errorbar whiskers ignore it, so accepting it there would be a no-op.
      markType !== 'bar' ||
      !['x', 'y', 'x2', 'y2'].includes(name) ||
      channel.type !== 'temporal'
    )
      errors.push({
        code: 'INVALID_VALUE',
        path: jsonPointer('encoding', name, 'interval'),
        message:
          'interval requires a temporal position channel of a bar mark and a calendar unit or finite positive milliseconds.',
        suggestion:
          'Use day, week, month, quarter, year, or a positive millisecond interval on a temporal position channel of a bar mark.',
      });
  }
}

/** Validate inferred and declared facet types, panel options and conflicting splits. */
export function validateFacetChannels(
  encoding: Channels,
  authored: Input,
  errors: ValidationError[],
): void {
  for (const channel of ['facet', 'row', 'column'] as const) {
    const facet = encoding[channel];
    if (!facet || typeof facet !== 'object') continue;
    if (facet.type && facet.type !== 'nominal' && facet.type !== 'ordinal') {
      const declared = (authored[channel] as Record<string, unknown>).type !== undefined;
      errors.push({
        message: `Spec error: encoding.${channel}.type must be "nominal" or "ordinal", got "${facet.type}"`,
        path: declared
          ? jsonPointer('encoding', channel, 'type')
          : jsonPointer('encoding', channel),
        code: declared ? 'INVALID_VALUE' : 'ENCODING_MISMATCH',
        suggestion: `Set encoding.${channel}.type to "nominal" or "ordinal"`,
      });
    }
    if (
      channel !== 'row' &&
      facet.columns !== undefined &&
      (!Number.isInteger(facet.columns) || Number(facet.columns) < 1)
    ) {
      errors.push({
        message: `Spec error: encoding.${channel}.columns must be a positive integer`,
        path: jsonPointer('encoding', channel, 'columns'),
        code: 'INVALID_VALUE',
        suggestion: 'Set columns to a positive integer (e.g. 3)',
      });
    }
    if (channel === 'facet') continue;
    if (encoding.facet && typeof encoding.facet === 'object') {
      errors.push({
        message: `Spec error: encoding.${channel} and encoding.facet cannot be used together`,
        path: jsonPointer('encoding', channel),
        code: 'INVALID_VALUE',
        suggestion: `Use either encoding.${channel} or encoding.facet, not both`,
      });
    }
    const otherChannel = channel === 'row' ? 'column' : 'row';
    if ((encoding as Record<string, unknown>)[otherChannel]) {
      errors.push({
        message:
          'Spec error: encoding.row and encoding.column cannot be used together (cross-product faceting is not yet supported)',
        path: jsonPointer('encoding', channel),
        code: 'INVALID_VALUE',
        suggestion: 'Use encoding.facet with columns for grid layout, or use only row or column',
      });
    }
  }
}
