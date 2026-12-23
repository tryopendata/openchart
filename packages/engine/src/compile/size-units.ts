/**
 * Turns every authored point size into a radius in pixels, before breakpoint channels merge.
 *
 * `sizeUnit` describes only the numbers in its own object, so each object converts while it
 * is still whole: `mark`, `encoding.size` and a breakpoint's `size` patch. Past this step no
 * code reads `sizeUnit`. What remains of it is a marker on the channel that asks the size
 * scale to interpolate in area.
 */
import { mergeEncoding } from './merge-encoding';

type Input = Record<string, unknown>;

/** Set on a size channel whose field maps linearly to area. A symbol, so it is never authored. */
const AREA_INTERPOLATION = /* @__PURE__ */ Symbol('area-interpolation');

/** The radius in pixels of a circle with the given area in square pixels. */
export function areaToRadius(area: number): number {
  return Math.sqrt(area / Math.PI);
}

/** Whether a converted size channel maps its field linearly to area. */
export function interpolatesInArea(channel: object): boolean {
  return (channel as { [AREA_INTERPOLATION]?: boolean })[AREA_INTERPOLATION] === true;
}

function isRecord(value: unknown): value is Input {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const convert = (value: unknown) => (typeof value === 'number' ? areaToRadius(value) : value);

/** Convert an object's `value`, which both a size channel and a single condition carry. */
function convertValue(source: Input): Input {
  return 'value' in source ? { ...source, value: convert(source.value) } : source;
}

function markInRadii(mark: unknown): unknown {
  if (!isRecord(mark) || mark.sizeUnit === undefined) return mark;
  const { sizeUnit, ...rest } = mark;
  return sizeUnit === 'area' && 'size' in rest ? { ...rest, size: convert(rest.size) } : rest;
}

function channelInRadii(channel: Input): Input {
  if (channel.sizeUnit === undefined) return channel;
  const { sizeUnit, ...rest } = channel;
  if (sizeUnit !== 'area') return { ...rest, [AREA_INTERPOLATION]: false };
  const { condition, scale } = rest;
  return {
    ...convertValue(rest),
    ...(Array.isArray(condition)
      ? { condition: condition.map((entry) => (isRecord(entry) ? convertValue(entry) : entry)) }
      : isRecord(condition)
        ? { condition: convertValue(condition) }
        : {}),
    ...(isRecord(scale) && Array.isArray(scale.range)
      ? { scale: { ...scale, range: scale.range.map(convert) } }
      : {}),
    [AREA_INTERPOLATION]: true,
  };
}

/**
 * Whether a breakpoint's size patch decides how its field interpolates, instead of keeping the
 * base's way: it names a unit, writes its own range, or adds a field to a base without one.
 */
export function patchSetsInterpolation(patch: Input, base: unknown): boolean {
  return (
    patch.sizeUnit !== undefined ||
    (isRecord(patch.scale) && patch.scale.range !== undefined) ||
    (patch.field !== undefined && !(isRecord(base) && base.field !== undefined))
  );
}

/** A patch that decides without naming a unit is in radii, so it interpolates as radii do. */
function patchInRadii(patch: Input, base: unknown): Input {
  if (patch.sizeUnit !== undefined || !patchSetsInterpolation(patch, base))
    return channelInRadii(patch);
  return { ...patch, [AREA_INTERPOLATION]: false };
}

/** A field in a patch replaces the base's condition, which would otherwise win over it. */
function patchedBase(encoding: Input, patch: Input): Input {
  if (patch.field === undefined || !isRecord(encoding.size)) return encoding;
  const { condition: _condition, ...size } = encoding.size;
  return { ...encoding, size };
}

/** Convert a chart's `mark.size` and `encoding.size` to radii. Returns a spec without units as is. */
export function withRadii<T extends object>(spec: T): T {
  const input = spec as Input;
  const mark = markInRadii(input.mark);
  const encoding = isRecord(input.encoding) ? input.encoding : undefined;
  const size = encoding && isRecord(encoding.size) ? channelInRadii(encoding.size) : undefined;
  const resized = size !== undefined && size !== encoding?.size;
  if (mark === input.mark && !resized) return spec;
  return { ...input, mark, ...(resized ? { encoding: { ...encoding, size } } : {}) } as T;
}

/** Convert a chart and a breakpoint's channel patch to radii, each in its own unit, then merge them. */
export function mergeInRadii<T extends object>(spec: T, patch: unknown): T {
  const base = withRadii(spec);
  if (!patch) return base;
  const channels = patch as Record<string, Input | undefined>;
  const authored = ((base as Input).encoding ?? {}) as Input;
  if (!isRecord(channels.size)) return { ...base, encoding: mergeEncoding(authored, channels) };
  const size = patchInRadii(channels.size, authored.size);
  const encoding = mergeEncoding(patchedBase(authored, size), { ...channels, size });
  return { ...base, encoding };
}
