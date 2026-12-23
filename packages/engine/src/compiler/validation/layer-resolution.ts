/** Validate the authored scale policies and effective positions of a flattened layer. */
import {
  type Breakpoint,
  type EncodingChannel,
  type FieldType,
  getBreakpoint,
  jsonPointer,
  type MarkType,
} from '@opendata-ai/openchart-core';
import { mergeEncoding } from '../../compile/merge-encoding';
import type { Columns } from '../../transforms/columns';
import type { LayerScope } from '../layer-scope';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import { isParseableDate } from './helpers';
import { resolveChannelTypes } from './position-types';

type Input = Record<string, unknown>;
type Axis = 'x' | 'y';
/** The leaf owns its overrides, while individual base channels can belong to ancestors. */
export interface ResolutionLeaf {
  node: Input;
  path: string;
  scope: LayerScope;
  columns?: Columns;
}

interface Position {
  channel: Partial<EncodingChannel>;
  type: FieldType | undefined;
  path: (property: string) => string;
}

/** One leaf's effective position channel at a breakpoint, with the author of each property. */
export function resolvePosition(
  leaf: ResolutionLeaf,
  axis: Axis,
  breakpoint?: Breakpoint,
): Position | undefined {
  const { node, path, scope } = leaf;
  const base = scope.encoding;
  if (!base || !isSpecObject(base[axis])) return;
  const override =
    breakpoint && isSpecObject(node.overrides) ? node.overrides[breakpoint] : undefined;
  const patch = isSpecObject(override) && isSpecObject(override.encoding) ? override.encoding : {};
  const change = patch[axis];
  if (!leaf.columns) return;
  const mark = isSpecObject(node.mark) ? node.mark.type : node.mark;
  const encoding = change ? mergeEncoding(base, patch as Record<string, Input>) : base;
  const channel = encoding[axis] as Partial<EncodingChannel>;
  const type = resolveChannelTypes(encoding, leaf.columns, mark as MarkType)[axis]?.type as
    | FieldType
    | undefined;
  return {
    channel,
    type,
    path(property) {
      const [key, nested] = property.split('/');
      const source = isSpecObject(change) ? change[key] : undefined;
      const changed = nested
        ? isSpecObject(source) && Object.hasOwn(source, nested)
        : source !== undefined;
      const owner = changed
        ? path + jsonPointer('overrides', breakpoint!)
        : (scope.channels.get(axis) ?? path);
      return `${owner}/encoding/${axis}/${property}`;
    },
  };
}

function matches(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((v, i) => v === b[i]);
  if (isSpecObject(a) && isSpecObject(b))
    return (
      a.field === b.field &&
      (a.op ?? 'sum') === (b.op ?? 'sum') &&
      (a.order ?? 'ascending') === (b.order ?? 'ascending')
    );
  return a === b;
}

function compatibleScale(kind: string, family: string | undefined) {
  if (family === 'categorical') return ['ordinal', 'band', 'point'].includes(kind);
  if (family === 'temporal') return kind === 'time' || kind === 'utc';
  return ['linear', 'log', 'pow', 'sqrt', 'symlog'].includes(kind);
}

function scaleChoices(axis: Axis, errors: ValidationError[]) {
  const choices = new Map<string, { value: unknown; path: string }>();
  const conflict = (a: string, b: string, key: string) => {
    // An override or local replacement can precede the leaf inheriting the base.
    const [ownerA] = a.split('/encoding/');
    const [ownerB] = b.split('/encoding/');
    const path =
      ownerA.startsWith(`${ownerB}/`) || (a.includes('/overrides/') && !b.includes('/overrides/'))
        ? a
        : b;
    errors.push({
      code: 'INVALID_VALUE',
      path,
      message:
        key === 'type'
          ? `Layers require matching ${axis}-field types.`
          : `Conflicting ${key} settings for the shared ${axis} scale.`,
      suggestion: `Use matching ${key} settings across layers or split them into separate figures.`,
    });
  };
  return function check(key: string, value: unknown, path: string): boolean {
    if (value === undefined) return true;
    const previous = choices.get(key);
    if (previous) {
      if (matches(previous.value, value)) return true;
      conflict(previous.path, path, key);
      return false;
    }
    choices.set(key, { value, path });
    if (key !== 'domainMin' && key !== 'domainMax') return true;
    const other = choices.get(key === 'domainMin' ? 'domainMax' : 'domainMin');
    if (!other || path === other.path) return true;
    const [lo, hi] = key === 'domainMin' ? [value, other.value] : [other.value, value];
    if (Number(lo) < Number(hi)) return true;
    conflict(other.path, path, 'domain bounds');
    return false;
  };
}

function checkMapping(
  { channel, type, path }: Position,
  axis: Axis,
  errors: ValidationError[],
  check: ReturnType<typeof scaleChoices>,
  shared: boolean,
) {
  const categorical = type === 'nominal' || type === 'ordinal';
  const typePath = path(channel.type ? 'type' : 'field');
  const family = categorical ? 'categorical' : type;
  if (!check('type', family, typePath)) return false;
  const scale = channel.scale ?? {};
  const kind = scale.type ?? (type === 'quantitative' ? 'linear' : undefined);
  if (kind && !compatibleScale(kind, family)) {
    errors.push({
      code: 'INVALID_VALUE',
      path: path('scale/type'),
      message: `The ${kind} scale cannot ${shared ? 'share' : 'draw'} a ${family} ${axis} position.`,
      suggestion: 'Use a compatible position scale or omit scale.type.',
    });
    return false;
  }
  if (kind && !categorical) check('scale type', kind, scale.type ? path('scale/type') : typePath);
  if (kind === 'pow')
    check(
      'exponent',
      scale.exponent ?? 1,
      path(scale.exponent === undefined ? 'scale/type' : 'scale/exponent'),
    );
  if (kind === 'log')
    check('base', scale.base ?? 10, path(scale.base === undefined ? 'scale/type' : 'scale/base'));
  if (kind === 'symlog')
    check(
      'constant',
      scale.constant ?? 1,
      path(scale.constant === undefined ? 'scale/type' : 'scale/constant'),
    );
  for (const key of ['reverse', 'clamp'] as const) check(key, scale[key], path(`scale/${key}`));
  return true;
}

/** With `shared` false, `positions` is one layer's own scale. */
function checkPositions(
  positions: Position[],
  axis: Axis,
  errors: ValidationError[],
  shared = true,
) {
  const check = scaleChoices(axis, errors);
  const explicit = positions.some((p) => p.channel.scale?.domain !== undefined);
  for (const position of positions) {
    if (!checkMapping(position, axis, errors, check, shared)) continue;
    const { channel, type, path } = position;
    const categorical = type === 'nominal' || type === 'ordinal';
    const scale = channel.scale ?? {};
    if (categorical && !explicit && channel.sort != null) check('sort', channel.sort, path('sort'));
    if (Array.isArray(scale.domain)) {
      if (
        !categorical &&
        (scale.domain.length !== 2 ||
          !scale.domain.every((v) =>
            type === 'temporal' ? isParseableDate(v) : Number.isFinite(v),
          ))
      ) {
        errors.push({
          code: 'INVALID_VALUE',
          path: path('scale/domain'),
          message: `Invalid domain for ${shared ? 'the shared' : 'this'} ${axis} scale.`,
          suggestion:
            type === 'temporal' ? 'Supply two valid dates.' : 'Supply two finite numbers.',
        });
        continue;
      }
      if (!check('domain', scale.domain, path('scale/domain'))) continue;
    }
    if (type === 'quantitative') {
      for (const [i, key] of (['domainMin', 'domainMax'] as const).entries()) {
        const value = scale.domain?.[i] ?? scale[key];
        const owner = path(scale.domain ? 'scale/domain' : `scale/${key}`);
        check(key, value, owner);
      }
    }
  }
}

/** Compare the base and every viewport, including combinations of fixed leaf widths. */
export function validateSharedPositions(
  leaves: ResolutionLeaf[],
  independent: Axis | undefined,
  errors: ValidationError[],
) {
  const widths = new Set<Breakpoint | undefined>([undefined]);
  for (const { node } of leaves)
    if (isSpecObject(node.overrides))
      for (const name of Object.keys(node.overrides)) widths.add(name as Breakpoint);
  const fixed = leaves.some(({ node }) => typeof node.width === 'number');
  if (fixed) for (const name of ['compact', 'medium', 'full'] as const) widths.add(name);
  for (const width of widths) {
    for (const axis of ['x', 'y'] as const) {
      if (axis === independent && axis === 'y') continue;
      const collect = (active: boolean) =>
        leaves.flatMap((leaf) => {
          const breakpoint =
            active && typeof leaf.node.width === 'number' ? getBreakpoint(leaf.node.width) : width;
          const candidate = resolvePosition(leaf, axis, breakpoint);
          return candidate ? [candidate] : [];
        });
      const check = (positions: Position[]) => {
        if (axis !== independent) checkPositions(positions, axis, errors);
        else for (const position of positions) checkPositions([position], axis, errors, false);
      };
      check(collect(false));
      if (fixed && width) check(collect(true));
    }
  }
}
