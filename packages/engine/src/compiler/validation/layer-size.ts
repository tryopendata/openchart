/** Layers share one size scale, so every sized point layer must interpolate it the same way. */
import { type Breakpoint, getBreakpoint, type MarkType } from '@opendata-ai/openchart-core';
import {
  areaToRadius,
  interpolatesInArea,
  mergeInRadii,
  patchSetsInterpolation,
} from '../../compile/size-units';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import type { ResolutionLeaf } from './layer-resolution';
import { resolveChannelTypes } from './position-types';

type Input = Record<string, unknown>;

/** How a leaf's size field interpolates at one width, and the object that decides it. */
interface Interpolation {
  area: boolean;
  /** The authored size object that decides, and its pointer. */
  authored: Input;
  path: string;
  /** The object is a breakpoint override that departs from the leaf's own base. */
  switched: boolean;
}

function interpolation(leaf: ResolutionLeaf, breakpoint: Breakpoint): Interpolation | undefined {
  const { node, path, scope, columns } = leaf;
  const mark = isSpecObject(node.mark) ? node.mark.type : node.mark;
  if ((mark !== 'point' && mark !== 'beeswarm') || !columns) return;
  const overrides = isSpecObject(node.overrides) ? node.overrides : {};
  const override = overrides[breakpoint];
  const patch = isSpecObject(override) ? override.encoding : undefined;
  const { encoding } = mergeInRadii({ encoding: scope.encoding ?? {} }, patch);
  const size = resolveChannelTypes(encoding, columns, mark as MarkType).size;
  if (!size || typeof size.field !== 'string' || size.type !== 'quantitative') return;
  const area = interpolatesInArea(size);
  const base = scope.encoding?.size as Input;
  const patched = isSpecObject(patch) && isSpecObject(patch.size) ? patch.size : undefined;
  if (patched && patchSetsInterpolation(patched, base)) {
    const switched = base.field === undefined || (base.sizeUnit === 'area') !== area;
    const owner = `${path}/overrides/${breakpoint}/encoding/size`;
    return { area, authored: patched, path: owner, switched };
  }
  const owner = `${scope.channels.get('size') ?? path}/encoding/size`;
  return { area, authored: base, path: owner, switched: false };
}

/** The whole replacement for a size object, with its range converted to the other unit. */
function conversion({ authored, path }: Interpolation, toArea: boolean): string {
  const convert = (value: unknown) =>
    typeof value === 'number'
      ? Number((toArea ? Math.PI * value * value : areaToRadius(value)).toPrecision(3))
      : value;
  const scale = isSpecObject(authored.scale) ? authored.scale : {};
  const range = Array.isArray(scale.range) ? scale.range.map(convert) : undefined;
  const sizeUnit = toArea ? 'area' : 'radius';
  const size = { ...authored, ...(range ? { scale: { ...scale, range } } : {}), sizeUnit };
  const formula = toArea ? 'area = pi * r^2' : 'r = sqrt(area / pi)';
  return `Set ${path} to ${JSON.stringify(size)}, which interpolates in ${sizeUnit} like the other layers${range ? ` (${formula})` : ''}.`;
}

/**
 * Compare sized layers at every width and report the later layer of each mismatch. The
 * suggestion repairs the earlier layer instead when only its override makes the two differ.
 */
export function validateSharedSizeUnits(leaves: ResolutionLeaf[], errors: ValidationError[]): void {
  const suggested = new Set<string>();
  for (const width of ['full', 'medium', 'compact'] as const) {
    const sized = leaves.flatMap((leaf) => {
      const fixed = typeof leaf.node.width === 'number' && getBreakpoint(leaf.node.width);
      return interpolation(leaf, fixed || width) ?? [];
    });
    const [first] = sized;
    const mixed = sized.find(({ area }) => area !== first.area);
    if (!mixed) continue;
    const suggestion = first.switched
      ? conversion(first, mixed.area)
      : conversion(mixed, first.area);
    if (suggested.has(suggestion)) continue;
    suggested.add(suggestion);
    const [own, other] = mixed.area ? ['area', 'radius'] : ['radius', 'area'];
    errors.push({
      code: 'INVALID_VALUE',
      path: `${mixed.path}${mixed.authored.sizeUnit === undefined ? '' : '/sizeUnit'}`,
      message: first.switched
        ? `Layers share one size scale, and at the ${first.path.split('/').at(-3)} breakpoint this layer interpolates in ${own} while ${first.path} switches an earlier one to ${other}.`
        : `Layers share one size scale, and this layer interpolates in ${own} while an earlier one uses ${other}.`,
      suggestion,
    });
  }
}
