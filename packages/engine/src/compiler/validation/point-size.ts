/** Sizes on point and beeswarm marks: the units and limits of every number an author can write. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { areaToRadius } from '../../compile/size-units';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';

type Input = Record<string, unknown>;

/** An authored number: its value, its dotted name, its pointer and the unit written beside it. */
interface AuthoredSize {
  value: unknown;
  name: string;
  path: string;
  /** The `sizeUnit` of the object holding the number, or undefined when omitted. */
  unit: unknown;
}

/**
 * Ceiling above which a point radius is, in practice, always an imported
 * Vega-Lite *area* value rather than an intentional radius. VL defines point
 * `size` as symbol area in px^2 (size: 110 is a ~12px-wide dot); openchart's
 * `mark.size` and `encoding.size` numbers are a radius in px (default 5) unless
 * `sizeUnit: 'area'` says otherwise, so VL-habit values render as
 * chart-swallowing discs. Radii up to the ceiling stay legal: a 50px bubble is
 * enormous but plausible as a deliberate choice. Areas are held to the same radius.
 */
const MAX_PLAUSIBLE_POINT_RADIUS = 50;
/** The area of a circle at that radius, rounded down. */
const MAX_AREA = 7853;

function radiusOf({ value, unit }: AuthoredSize): number {
  return unit === 'area' ? areaToRadius(value as number) : (value as number);
}

function oversizeError(size: AuthoredSize): ValidationError {
  const { name, path, unit } = size;
  const value = size.value as number;
  if (unit === 'area')
    return {
      message: `Spec error: ${name} is an area in square pixels, and ${value} would draw a circle with a ${Math.round(areaToRadius(value))}px radius. The limit is ${MAX_PLAUSIBLE_POINT_RADIUS}px.`,
      path,
      code: 'INVALID_VALUE',
      suggestion: `Use an area of ${MAX_AREA} or less. For example, 400 draws a radius of 11.3 px (r = sqrt(area / pi)).`,
    };
  const converted = areaToRadius(value);
  const radii = 'write a radius in px (default 5, typical 2-12).';
  return {
    message: `Spec error: ${name} is a radius in pixels, and ${value} would draw a ${Math.round(value * 2)}px-wide circle. Vega-Lite's point size is an area in px^2 instead.`,
    path,
    code: 'INVALID_VALUE',
    suggestion:
      converted > MAX_PLAUSIBLE_POINT_RADIUS
        ? `As an area, ${value} is also over the ${MAX_PLAUSIBLE_POINT_RADIUS}px radius limit, so ${radii}`
        : `If ${value} is an area, write sizeUnit: "area" beside it or use ${Math.max(1, Math.round(converted))} (r = sqrt(area / pi)). Otherwise, ${radii}`,
  };
}

/** Check one constant: a nonnegative finite number whose radius stays under the ceiling. */
function checkConstant(size: AuthoredSize, errors: ValidationError[]): void {
  const { value, name, path, unit } = size;
  if (value === undefined) return;
  if (typeof value === 'number' && value >= 0 && Number.isFinite(value)) {
    if (radiusOf(size) > MAX_PLAUSIBLE_POINT_RADIUS) errors.push(oversizeError(size));
    return;
  }
  const [noun, example] =
    unit === 'area'
      ? ['area in square pixels', 'Use an area in px^2, e.g. 113, which draws a radius of 6 px']
      : [
          'radius in pixels',
          'Use a radius in px, e.g. 6, or an area with sizeUnit: "area", e.g. 113',
        ];
  errors.push({
    message: `Spec error: ${name} must be a nonnegative ${noun}, got ${typeof value === 'number' ? value : JSON.stringify(value)}`,
    path,
    code: typeof value === 'number' ? 'INVALID_VALUE' : 'INVALID_TYPE',
    suggestion: `${example} (r = sqrt(area / pi)).`,
  });
}

/** A condition picks between constants: a field's raw values have no pixel scale to read. */
function checkConditions(size: Input, errors: ValidationError[]): void {
  const listed = Array.isArray(size.condition);
  const conditions = listed ? (size.condition as unknown[]) : [size.condition];
  for (const [index, condition] of conditions.entries()) {
    if (!isSpecObject(condition)) continue;
    const at = ['encoding', 'size', 'condition', ...(listed ? [index] : [])];
    const name = `encoding.size.condition${listed ? `[${index}]` : ''}`;
    if (condition.field !== undefined)
      errors.push({
        message: `Spec error: ${name}.field has no size scale to turn its values into pixels.`,
        path: jsonPointer(...at, 'field'),
        code: 'INVALID_VALUE',
        suggestion:
          'Give the condition a value, e.g. { test: { field: "pop", gte: 1000 }, value: 12 }, or map the field with size: { field: "pop", type: "quantitative" }.',
      });
    checkConstant(
      {
        value: condition.value,
        name: `${name}.value`,
        path: jsonPointer(...at, 'value'),
        unit: size.sizeUnit,
      },
      errors,
    );
  }
}

/** Shape, sign and type of a range are checked with every other channel's. */
function checkRange(size: Input, prefix: string, errors: ValidationError[]): void {
  const range = isSpecObject(size.scale) ? size.scale.range : undefined;
  if (!Array.isArray(range)) return;
  const authored = range.map((value) => ({
    value,
    name: 'encoding.size.scale.range',
    path: `${prefix}/encoding/size/scale/range`,
    unit: size.sizeUnit,
  }));
  const worst = authored.find(
    (entry) => typeof entry.value === 'number' && radiusOf(entry) > MAX_PLAUSIBLE_POINT_RADIUS,
  );
  if (worst) errors.push(oversizeError(worst));
}

function unsupportedSizeErrors(spec: Input, markType: string): ValidationError[] {
  return ['mark', 'encoding'].flatMap((key) => {
    const block = spec[key];
    if (!isSpecObject(block) || block.size === undefined) return [];
    return [
      {
        code: 'INVALID_VALUE',
        path: jsonPointer(key, 'size'),
        message: `${key}.size has no effect on a ${markType} mark.`,
        suggestion: 'Remove size or use mark: "point" with a size in pixels or a size field.',
      },
    ];
  });
}

/** Every authored `encoding.size` object, the base first, with the pointer of what holds it. */
function authoredChannels(spec: Input): { size: Input; prefix: string }[] {
  const holders = [{ holder: spec, prefix: '' }];
  if (isSpecObject(spec.overrides))
    for (const [breakpoint, override] of Object.entries(spec.overrides))
      if (isSpecObject(override))
        holders.push({ holder: override, prefix: jsonPointer('overrides', breakpoint) });
  return holders.flatMap(({ holder, prefix }) =>
    isSpecObject(holder.encoding) && isSpecObject(holder.encoding.size)
      ? [{ size: holder.encoding.size, prefix }]
      : [],
  );
}

/** A unit with no number of its own would look like it converts someone else's. */
function checkUnitHasNumber(
  mark: Input | undefined,
  channels: ReturnType<typeof authoredChannels>,
  errors: ValidationError[],
): void {
  if (mark?.sizeUnit !== undefined && mark.size === undefined)
    errors.push({
      message: 'Spec error: mark.sizeUnit describes mark.size only, and this mark has no size.',
      path: '/mark/sizeUnit',
      code: 'INVALID_VALUE',
      suggestion:
        channels.length > 0
          ? `Move it to the channel: size: { ..., sizeUnit: "${mark.sizeUnit}" }.`
          : `Write mark.size beside it, e.g. ${mark.sizeUnit === 'area' ? 113 : 6}, or remove it.`,
    });
  const base = channels.find(({ prefix }) => prefix === '')?.size;
  if (!base || base.field !== undefined) return;
  for (const { size, prefix } of channels) {
    if (prefix === '' || size.sizeUnit === undefined || size.field !== undefined) continue;
    if (isSpecObject(size.scale) && size.scale.range !== undefined) continue;
    errors.push({
      message:
        'Spec error: this sizeUnit describes numbers written in the override, and there are none.',
      path: `${prefix}/encoding/size/sizeUnit`,
      code: 'INVALID_VALUE',
      suggestion: 'Remove it, or write sizeUnit beside the value in the base encoding.size.',
    });
  }
}

/**
 * Check every size an author wrote on a chart, in the base spec and in each breakpoint
 * override, against the unit written beside it and at the place it was written. A number that
 * would silently draw the wrong circle fails with the conversion; its unit is never guessed.
 */
export function validatePointSize(spec: Input, errors: ValidationError[]): void {
  const mark = isSpecObject(spec.mark) ? spec.mark : undefined;
  const markType = mark ? mark.type : spec.mark;
  if (markType === 'circle' || markType === 'lollipop') {
    errors.push(...unsupportedSizeErrors(spec, markType));
    return;
  }
  const channels = authoredChannels(spec);
  if (markType !== 'point' && markType !== 'beeswarm') {
    for (const { size, prefix } of channels) {
      if (size.sizeUnit === undefined) continue;
      errors.push({
        message: `Spec error: sizeUnit applies to point and beeswarm marks, not ${markType}.`,
        path: `${prefix}/encoding/size/sizeUnit`,
        code: 'INVALID_VALUE',
        suggestion:
          'Remove sizeUnit. In a layer, put a size with a unit on the point layer instead of the shared encoding.',
      });
    }
    return;
  }

  checkConstant(
    { value: mark?.size, name: 'mark.size', path: '/mark/size', unit: mark?.sizeUnit },
    errors,
  );
  checkUnitHasNumber(mark, channels, errors);
  for (const { size, prefix } of channels) {
    if (size.condition !== undefined) checkConditions(size, errors);
    // The channel check reports a constant of the wrong type.
    if (size.condition !== undefined || typeof size.value === 'number')
      checkConstant(
        {
          value: size.value,
          name: 'encoding.size.value',
          path: '/encoding/size/value',
          unit: size.sizeUnit,
        },
        errors,
      );
    // A beeswarm range in plain radii has no ceiling: existing swarms may use one above it.
    if (markType === 'point' || size.sizeUnit !== undefined) checkRange(size, prefix, errors);
  }
}
