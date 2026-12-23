/**
 * Diagnostics for Vega-Lite's `xOffset` and `yOffset`, which OpenChart does not have. Each one
 * answers with the `stack: 'group'` form of the channels the author wrote.
 */
import {
  type DataRow,
  jsonPointer,
  type MarkType,
  type Transform,
} from '@opendata-ai/openchart-core';
import { transformedColumns } from '../../transforms/columns';
import { inheritLayer, type LayerScope } from '../layer-scope';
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
}

/** One mark that draws with the offset, and the channels it inherits. */
interface Leaf {
  node: Input;
  path: string;
  scope: LayerScope;
}

const has = (encoding: unknown, name: Offset): encoding is Input =>
  isSpecObject(encoding) && encoding[name] !== undefined;

/** Type the channels from the rows when the draft holds usable ones. */
function typedChannels(scope: LayerScope, mark: string): Record<string, Input | undefined> {
  const encoding = Object.fromEntries(
    Object.entries(scope.encoding ?? {}).filter(([, channel]) => isSpecObject(channel)),
  );
  const data = isSpecObject(scope.data) ? scope.data.values : scope.data;
  const rows = Array.isArray(data) && data.every(isSpecObject) ? data : [];
  const columns = transformedColumns(rows as DataRow[], scope.transforms as Transform[]);
  return resolveChannelTypes(encoding, columns, mark as MarkType);
}

const categorical = (type: unknown) => type === 'nominal' || type === 'ordinal';

/** The color channel that names the offset's series. Undefined when the authored one already does. */
function seriesColor(scope: LayerScope, field: string, types: Record<string, Input | undefined>) {
  const authored = scope.encoding?.color;
  const color = isSpecObject(authored) && authored.field === field ? authored : undefined;
  const timeUnit = types.offset?.timeUnit;
  const sameUnit = JSON.stringify(color?.timeUnit) === JSON.stringify(timeUnit);
  if (color && sameUnit && categorical(types.color?.type)) return;
  const type = color?.type ?? types.offset?.type;
  return {
    ...color,
    field,
    ...(sameUnit ? {} : { timeUnit }),
    type: categorical(type) ? type : 'ordinal',
  };
}

/** Slots follow the rows, so an authored order has to move there. */
function orderNote({ sort, scale }: Input): string {
  const order = isSpecObject(scale) && Array.isArray(scale.domain) ? scale.domain : sort;
  if (order === undefined || order === null) return '';
  const follow = ' Slots follow the order in which series first appear in the data, so ';
  return Array.isArray(order)
    ? `${follow}put the rows in the order ${order.map((name) => JSON.stringify(name)).join(', ')}.`
    : `${follow}sort the rows to keep this order.`;
}

/** The channels that group one bar, or the reason its mark has no grouped form. */
function translation(name: Offset, { node, path, scope }: Leaf) {
  const { mark } = node;
  const type = isSpecObject(mark) ? mark.type : mark;
  const only = (reason: string) => ({ reason: `Remove ${name}. ${reason}`, bar: type === 'bar' });
  if (type === 'histogram')
    return only(
      'Histogram series overlap in each bin; use stack: "zero" on y to stack them or encoding.facet to separate them.',
    );
  if (type !== 'bar')
    return only(
      'Only bars sit side by side, with mark: "bar" and stack: "group" on the quantitative channel.',
    );
  if (isSpecObject(mark) && mark.mirror === true)
    return only('Mirrored bars already place the two series on opposite sides.');
  const offset = scope.encoding?.[name];
  if (!isSpecObject(offset) || typeof offset.field !== 'string')
    return only('Bars are centered in their category, and stack: "group" spaces series evenly.');
  const types = typedChannels({ ...scope, encoding: { ...scope.encoding, offset } }, 'bar');
  const { x, y, x2 } = types;
  if (x?.type === 'quantitative' && y?.type === 'quantitative' && (x2 || x.bin))
    return only(
      'Series overlap in each bin; use stack: "zero" on y to stack them or encoding.facet to separate them.',
    );
  const vertical = y?.type === 'quantitative' || (x?.type !== 'quantitative' && name === 'xOffset');
  const axis = vertical ? 'y' : 'x';
  const value = scope.encoding?.[axis];
  const color = seriesColor(scope, offset.field, types);
  const channels = {
    [axis]: { ...(isSpecObject(value) ? value : {}), stack: 'group' },
    ...(color ? { color } : {}),
  };
  const other = types.color?.field;
  const replaced =
    typeof other === 'string' && other !== offset.field
      ? `, so this replaces the "${other}" color`
      : '';
  return {
    use: Object.entries(channels)
      .map(([key, channel]) => `"${key}": ${JSON.stringify(channel)}`)
      .join(', '),
    // A layer replaces a whole inherited channel, so the bar's copy never reaches its siblings.
    inherited: Object.keys(channels).some((key) => (scope.channels.get(key) ?? path) !== path),
    note: ` Each color gets its own slot${replaced}.${orderNote(offset)}`,
  };
}

/** The marks at or below a node that draw with the offset it wrote. */
function offsetLeaves(name: Offset, leaf: Leaf, above: readonly object[] = []): Leaf[] {
  const { node, path, scope } = leaf;
  if (!Array.isArray(node.layer)) return [leaf];
  const within = [...above, node];
  return node.layer.flatMap((child: unknown, index) => {
    if (!isSpecObject(child) || within.includes(child) || has(child.encoding, name)) return [];
    const at = path + jsonPointer('layer', index);
    return offsetLeaves(
      name,
      { node: child, path: at, scope: inheritLayer(scope, child, at) },
      within,
    );
  });
}

/** Translate for the bars that draw with the offset; other marks only explain it without them. */
function suggestionFor(name: Offset, owner: Leaf): string {
  const leaves = offsetLeaves(name, owner);
  const plans = leaves.map((leaf) => ({ path: leaf.path, ...translation(name, leaf) }));
  const grouped = plans.flatMap((plan) => ('use' in plan ? [plan] : []));
  if (!grouped.length) {
    const reasons = plans.flatMap((plan) => ('reason' in plan ? [plan] : []));
    return (reasons.find(({ bar }) => bar) ?? reasons[0])?.reason ?? `Remove ${name}.`;
  }
  const notes = [...new Set(grouped.map(({ note }) => note))].join('');
  const [first] = grouped;
  if (first.path === owner.path && !first.inherited)
    return `Remove ${name} and use ${first.use}.${notes}`;
  const layers = grouped.map(({ path, use }) => ` In ${path}/encoding use ${use}.`);
  return `Remove ${name}.${layers.join('')}${notes}`;
}

/** Find the unsupported offsets a chart or layer wrote, in its encoding and its overrides. */
export function offsetProblems(spec: Input, path: string, scope: LayerScope): OffsetProblem[] {
  const problems: OffsetProblem[] = [];
  for (const name of OFFSETS) {
    const message = `encoding.${name} is not supported. Bars sit side by side with stack: "group".`;
    if (has(spec.encoding, name))
      problems.push({
        path: jsonPointer('encoding', name),
        message,
        suggestion: suggestionFor(name, { node: spec, path, scope }),
      });
    if (Array.isArray(spec.layer) || !isSpecObject(spec.overrides)) continue;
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
