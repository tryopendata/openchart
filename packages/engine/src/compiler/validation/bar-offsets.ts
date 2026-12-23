/**
 * Diagnostics for Vega-Lite's `xOffset` and `yOffset`, which OpenChart does not have. Each one
 * answers with the `stack: 'group'` form of the channels the author wrote.
 */
import { type DataRow, jsonPointer, type MarkType } from '@opendata-ai/openchart-core';
import { sourceColumns } from '../../transforms/columns';
import type { LayerScope } from '../layer-scope';
import { isSpecObject } from './collect';
import { resolveChannelTypes } from './position-types';

type Input = Record<string, unknown>;

const OFFSETS = ['xOffset', 'yOffset'] as const;
type Offset = (typeof OFFSETS)[number];

/** An offset error with the pointer to its channel, relative to the node that wrote it. */
export interface OffsetProblem {
  path: string;
  message: string;
  suggestion: string;
  /** The node that wrote the channel, when a layer inherited it. */
  owner?: string;
}

const has = (encoding: unknown, name: Offset): encoding is Input =>
  isSpecObject(encoding) && encoding[name] !== undefined;

/** Type the channels from the rows when the draft holds usable ones. */
function typedChannels(scope: LayerScope, mark: string): Record<string, Input | undefined> {
  const encoding = Object.fromEntries(
    Object.entries(scope.encoding ?? {}).filter(([, channel]) => isSpecObject(channel)),
  );
  const rows = Array.isArray(scope.data) && scope.data.every(isSpecObject) ? scope.data : [];
  return resolveChannelTypes(encoding, sourceColumns(rows as DataRow[]), mark as MarkType);
}

/** The color channel that names the offset's series, in a type that can form slots. */
function seriesColor(scope: LayerScope, field: string, types: Record<string, Input | undefined>) {
  const authored = scope.encoding?.color;
  const color = isSpecObject(authored) && authored.field === field ? authored : undefined;
  const type = types.color?.field === field ? types.color.type : types.offset?.type;
  const measured = type === 'quantitative' || type === 'temporal';
  if (color && !measured) return { color, kept: true };
  return { color: { ...color, field, type: measured ? 'ordinal' : (type ?? 'nominal') } };
}

function translation(name: Offset, mark: unknown, scope: LayerScope): string {
  const type = isSpecObject(mark) ? mark.type : mark;
  if (type === 'histogram')
    return `Remove ${name}. Histogram series overlap in each bin; use stack: "zero" on y to stack them or encoding.facet to separate them.`;
  if (type !== 'bar')
    return `Remove ${name}. Only bars sit side by side, with mark: "bar" and stack: "group" on the quantitative channel.`;
  if (isSpecObject(mark) && mark.mirror === true)
    return `Remove ${name}. Mirrored bars already place the two series on opposite sides.`;
  const offset = scope.encoding?.[name];
  const field = isSpecObject(offset) ? offset.field : undefined;
  if (typeof field !== 'string')
    return `Remove ${name}. Bars are centered in their category, and stack: "group" spaces series evenly.`;
  const types = typedChannels({ ...scope, encoding: { ...scope.encoding, offset } }, 'bar');
  const { x, y, x2 } = types;
  if (x?.type === 'quantitative' && y?.type === 'quantitative' && (x2 || x.bin))
    return `Remove ${name}. Series overlap in each bin; use stack: "zero" on y to stack them or encoding.facet to separate them.`;
  const vertical = y?.type === 'quantitative' || (x?.type !== 'quantitative' && name === 'xOffset');
  const axis = vertical ? 'y' : 'x';
  const value = scope.encoding?.[axis];
  const { color, kept } = seriesColor(scope, field, types);
  const channel = JSON.stringify({ ...(isSpecObject(value) ? value : {}), stack: 'group' });
  if (kept) return `Remove ${name} and use "${axis}": ${channel}. Each color gets its own slot.`;
  const other = types.color?.field;
  const replaced =
    typeof other === 'string' && other !== field
      ? ` Each color gets its own slot, so this replaces the "${other}" color.`
      : ' Each color gets its own slot.';
  return `Remove ${name} and use "${axis}": ${channel}, "color": ${JSON.stringify(color)}.${replaced}`;
}

/** Find the unsupported offsets of one mark, in its own or inherited encoding and its overrides. */
export function offsetProblems(spec: Input, scope: LayerScope): OffsetProblem[] {
  const problems: OffsetProblem[] = [];
  for (const name of OFFSETS) {
    const message = `encoding.${name} is not supported. Bars sit side by side with stack: "group".`;
    if (has(scope.encoding, name))
      problems.push({
        path: jsonPointer('encoding', name),
        message,
        suggestion: translation(name, spec.mark, scope),
        owner: scope.channels.get(name),
      });
    if (!isSpecObject(spec.overrides)) continue;
    for (const [breakpoint, override] of Object.entries(spec.overrides)) {
      if (!isSpecObject(override) || !has(override.encoding, name)) continue;
      problems.push({
        path: jsonPointer('overrides', breakpoint, 'encoding', name),
        message,
        suggestion: `Remove ${name} and set stack: "group" on the quantitative channel of this override. Each color gets its own slot.`,
      });
    }
  }
  return problems;
}
