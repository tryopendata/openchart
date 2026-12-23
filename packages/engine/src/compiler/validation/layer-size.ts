/** Layers share one size scale, so every sized point layer must interpolate it the same way. */
import {
  type Breakpoint,
  type EncodingChannel,
  getBreakpoint,
  type MarkType,
} from '@opendata-ai/openchart-core';
import { interpolatesInArea, mergeInRadii } from '../../compile/size-units';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import type { ResolutionLeaf } from './layer-resolution';
import { resolveChannelTypes } from './position-types';

type Input = Record<string, unknown>;

/** How a leaf's size field interpolates at one width, and where that was written. */
function interpolation(leaf: ResolutionLeaf, breakpoint: Breakpoint) {
  const { node, path, scope, columns } = leaf;
  const mark = isSpecObject(node.mark) ? node.mark.type : node.mark;
  if ((mark !== 'point' && mark !== 'beeswarm') || !columns) return;
  const overrides = isSpecObject(node.overrides) ? node.overrides : {};
  const override = overrides[breakpoint];
  const patch = isSpecObject(override) ? override.encoding : undefined;
  const { encoding } = mergeInRadii({ encoding: scope.encoding ?? {} }, patch);
  const size = resolveChannelTypes(encoding, columns, mark as MarkType).size;
  if (!size || typeof size.field !== 'string' || size.type !== 'quantitative') return;
  const patched = isSpecObject(patch) && isSpecObject(patch.size) ? patch.size : undefined;
  const decides =
    patched?.sizeUnit !== undefined ||
    (isSpecObject(patched?.scale) && (patched.scale as EncodingChannel['scale'])?.range);
  const authored = (decides ? patched : scope.encoding?.size) as Input;
  const owner = decides ? `${path}/overrides/${breakpoint}` : (scope.channels.get('size') ?? path);
  return {
    area: interpolatesInArea(size),
    path: `${owner}/encoding/size${authored.sizeUnit === undefined ? '' : '/sizeUnit'}`,
  };
}

/** Compare sized layers at every width, and report the later layer of the first mismatch. */
export function validateSharedSizeUnits(leaves: ResolutionLeaf[], errors: ValidationError[]): void {
  for (const width of ['full', 'medium', 'compact'] as const) {
    const sized = leaves.flatMap((leaf) => {
      const fixed = typeof leaf.node.width === 'number' && getBreakpoint(leaf.node.width);
      return interpolation(leaf, fixed || width) ?? [];
    });
    const mixed = sized.find(({ area }) => area !== sized[0].area);
    if (!mixed || errors.some(({ path }) => path === mixed.path)) continue;
    errors.push({
      code: 'INVALID_VALUE',
      path: mixed.path,
      message: `Layers share one size scale, and this layer interpolates in ${mixed.area ? 'area' : 'radius'} while an earlier one uses ${mixed.area ? 'radius' : 'area'}.`,
      suggestion: `Write the same sizeUnit on every sized layer, e.g. size: { field: "pop", sizeUnit: "${mixed.area ? 'radius' : 'area'}" }, and convert its range (r = sqrt(area / pi)).`,
    });
  }
}
