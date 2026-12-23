/**
 * Validation of `stack: 'group'` and `stack: 'overlay'`, which only ordinary bars and histograms
 * draw. The other `stack` values apply to areas too and are checked by the grammar alone.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { hasTimeEncoding } from '../../playback/time-spec';
import type { ValidationError } from '../types';

type Input = Record<string, unknown>;
type Channels = Record<string, Input | undefined>;
type Arrangement = 'group' | 'overlay';

/** What to write instead on a mark that is not a bar. */
function markSuggestion(mark: string, stack: Arrangement): string {
  if (mark === 'area' || mark === 'density')
    return stack === 'overlay'
      ? 'Use stack: null, which draws overlapping areas from one baseline.'
      : 'Use mark: "bar" for side-by-side series, or stack: null for overlapping areas.';
  if (mark === 'line') return 'Remove stack. Lines already share one baseline and overlap.';
  return `Remove stack, or use mark: "bar" with a color field to ${stack} series.`;
}

/** The quantitative channel of a bar, whose `stack` arranges the series. */
function valueAxis({ x, y }: Channels, binned: boolean): 'x' | 'y' | undefined {
  if (binned || (y?.type === 'quantitative' && x?.type !== 'quantitative')) return 'y';
  return x?.type === 'quantitative' && y?.type !== 'quantitative' ? 'x' : undefined;
}

function problemWith(
  stack: Arrangement,
  name: string,
  mark: string,
  spec: Input,
): Pick<ValidationError, 'message' | 'suggestion'> | undefined {
  const encoding = spec.encoding as Channels;
  if (mark !== 'bar' && mark !== 'histogram')
    return {
      message: `stack: "${stack}" applies only to bars, not to mark "${mark}".`,
      suggestion: markSuggestion(mark, stack),
    };
  // validateMirror rejects a stack on x itself.
  if ((spec.mark as { mirror?: unknown }).mirror === true)
    return name === 'x'
      ? undefined
      : {
          message: `Mirrored bars have a fixed arrangement, so stack: "${stack}" has no effect.`,
          suggestion: `Remove stack from encoding.${name}.`,
        };
  const { x, x2, y, color } = encoding;
  const binned =
    mark === 'histogram' ||
    (x?.type === 'quantitative' && y?.type === 'quantitative' && !!(x2 || x.bin));
  const axis = valueAxis(encoding, binned);
  // Two categories or two numbers are not a bar; the position check explains that.
  if (!axis) return;
  if (name !== axis)
    return {
      message: `stack: "${stack}" belongs on the quantitative channel, not on ${name}.`,
      suggestion: `Move stack: "${stack}" to encoding.${axis}.`,
    };
  if (binned) {
    if (stack === 'overlay') return;
    return {
      message: 'Histogram bars span their bins, so series cannot sit side by side inside one.',
      suggestion:
        'Use stack: "overlay" (the default for bins), stack: "zero" to stack the counts, or encoding.facet for one panel per series.',
    };
  }
  if (typeof color?.field !== 'string' || color.type === 'quantitative')
    return {
      message: `stack: "${stack}" needs a nominal or ordinal color field that names the series.`,
      suggestion:
        'Add encoding.color with the series field, for example color: { field: "series", type: "nominal" }, or remove stack.',
    };
  if (stack === 'overlay' && hasTimeEncoding(spec))
    return {
      message: 'Overlaid bars cannot play over encoding.time.',
      suggestion:
        'Use stack: "group" to keep the animation, or remove encoding.time and filter the data to one period.',
    };
}

/**
 * Append an error at each `stack: 'group'` or `'overlay'` the chart cannot draw. `spec.encoding`
 * carries resolved channel types.
 */
export function validateBarArrangement(
  spec: Input,
  markType: string,
  errors: ValidationError[],
): void {
  for (const [name, value] of Object.entries(spec.encoding as Input)) {
    const listed = Array.isArray(value);
    for (const [index, channel] of (listed ? value : [value]).entries()) {
      const stack = (channel as Input | null | undefined)?.stack;
      if (stack !== 'group' && stack !== 'overlay') continue;
      const problem = problemWith(stack, name, markType, spec);
      if (!problem) continue;
      const path = listed
        ? jsonPointer('encoding', name, index, 'stack')
        : jsonPointer('encoding', name, 'stack');
      errors.push({ code: 'INVALID_VALUE', path, ...problem });
    }
  }
}
