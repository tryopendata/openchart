/** Validate the facet channel a multi-leaf layer splits its panels by. */
import {
  type Breakpoint,
  getBreakpoint,
  jsonPointer,
  type MarkType,
  type ResolveConfig,
  type ResolveMode,
} from '@opendata-ai/openchart-core';
import { mergeEncoding } from '../../compile/merge-encoding';
import { panelResolution } from '../../compile/panel-resolution';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';
import type { ResolutionLeaf } from './layer-resolution';

type Input = Record<string, unknown>;
type FacetName = 'facet' | 'row' | 'column';
const FACETS: readonly FacetName[] = ['facet', 'row', 'column'];

/** Marks whose panels match a single faceted chart when layered. */
const PANEL_MARKS: ReadonlySet<string> = new Set<MarkType>([
  'line',
  'area',
  'point',
  'bar',
  'rule',
  'text',
  'tick',
  'circle',
  'lollipop',
  'range',
  'errorbar',
  'rect',
  'beeswarm',
  'histogram',
  'density',
]);

/** The panel scale modes a faceted layer resolves to. Undefined for a layer without panels. */
export type PanelModes = Record<'x' | 'y', ResolveMode> | undefined;

function facetName(encoding: unknown): FacetName | undefined {
  return isSpecObject(encoding)
    ? FACETS.find((name) => isSpecObject(encoding[name]) && encoding[name])
    : undefined;
}

function* treeNodes(node: Input, path = ''): Generator<{ node: Input; path: string }> {
  yield { node, path };
  if (Array.isArray(node.layer))
    for (const [index, child] of node.layer.entries())
      if (isSpecObject(child)) yield* treeNodes(child, path + jsonPointer('layer', index));
}

/** Read the panel policy of a layer with two or more leaves before its leaves are validated. */
export function panelModes(root: Input): PanelModes {
  const nodes = [...treeNodes(root)].map(({ node }) => node);
  const name = nodes.map(({ encoding }) => facetName(encoding)).find(Boolean);
  if (!name || nodes.filter((node) => !Array.isArray(node.layer)).length < 2) return undefined;
  const resolve = isSpecObject(root.resolve) ? (root.resolve as ResolveConfig) : undefined;
  return panelResolution(resolve, name === 'facet' ? 'wrap' : name);
}

interface PanelSplit {
  name: FacetName;
  definition: string;
  path: string;
}

/** One effective channel of a leaf at a breakpoint, and the place to edit it. */
function channelAt({ node, path, scope }: ResolutionLeaf, name: string, width?: Breakpoint) {
  if (!isSpecObject(scope.encoding?.[name])) return undefined;
  const breakpoint = width && typeof node.width === 'number' ? getBreakpoint(node.width) : width;
  const override =
    breakpoint && isSpecObject(node.overrides) ? node.overrides[breakpoint] : undefined;
  const patch = isSpecObject(override) && isSpecObject(override.encoding) ? override.encoding : {};
  const owner = patch[name]
    ? path + jsonPointer('overrides', breakpoint!)
    : (scope.channels.get(name) ?? path);
  return {
    channel: mergeEncoding(scope.encoding!, patch as Record<string, Input>)[name] as Input,
    path: owner + jsonPointer('encoding', name),
  };
}

/** The facet one leaf uses. Overrides cannot change it. */
function splitOf(leaf: ResolutionLeaf): PanelSplit | undefined {
  const name = facetName(leaf.scope.encoding);
  const effective = name && channelAt(leaf, name);
  if (!effective) return undefined;
  const { field, sort = 'ascending', columns = null } = effective.channel;
  return {
    name,
    // A row is always one column wide, whatever `columns` says.
    definition: JSON.stringify([name, field, sort, name === 'row' ? null : columns]),
    path: effective.path,
  };
}

/** Panels have one axis per position, so a leaf cannot put its own on the other side. */
function checkSides(
  leaves: ResolutionLeaf[],
  breakpoint?: Breakpoint,
): ValidationError | undefined {
  for (const axis of ['x', 'y'] as const) {
    const sides = leaves.flatMap((leaf) => {
      const effective = channelAt(leaf, axis, breakpoint);
      if (!effective) return [];
      const { axis: config } = effective.channel;
      return [{ side: isSpecObject(config) ? config.orient : undefined, path: effective.path }];
    });
    // The first leaf owns the axis, so a later one that says nothing about sides follows it.
    const shown = sides[0]?.side ?? (axis === 'y' ? 'left' : 'bottom');
    const authored = sides.find(({ side }) => side !== undefined && side !== shown);
    if (!authored) continue;
    return {
      code: 'INVALID_VALUE',
      path: `${authored.path}/axis/orient`,
      message: `Faceted layers share one ${axis} axis in each panel, so one layer cannot move it to the ${authored.side}.`,
      suggestion: `Remove axis.orient here, or facet each measure in its own chart. In a faceted layer, resolve.scale.${axis} controls sharing between panels.`,
    };
  }
  return undefined;
}

function checkSplits(leaves: ResolutionLeaf[]): ValidationError | undefined {
  const splits = leaves.map(splitOf);
  const index = splits.findIndex(Boolean);
  const first = splits[index];
  if (!first) return undefined;
  const missing = splits.indexOf(undefined);
  if (missing >= 0)
    return {
      code: 'INVALID_VALUE',
      path: first.path,
      message: `Every layer in a faceted figure needs the same panels, but ${leaves[missing].path} has no ${first.name} channel.`,
      suggestion: `Move encoding.${first.name} to the root layer so every layer inherits it.`,
    };
  const other = splits.find((split) => split?.definition !== first.definition);
  return other
    ? {
        code: 'INVALID_VALUE',
        path: other.path,
        message: `Layers in a faceted figure must split into the same panels. ${leaves[index].path} and ${leaves[splits.indexOf(other)].path} use different ${first.name === other.name ? `${first.name} definitions` : 'facet channels'}.`,
        suggestion: `Set encoding.${first.name} once on the root layer and remove it from the layers inside.`,
      }
    : undefined;
}

interface Unsupported {
  label: string;
  /** The setting, relative to the object that holds it. */
  path: string;
  suggestion: string;
}

/** Settings that a panel holding several marks cannot draw. */
function unsupportedSetting(node: Input): Unsupported | undefined {
  const mark = isSpecObject(node.mark) ? node.mark : { type: node.mark };
  if (typeof mark.type === 'string' && !PANEL_MARKS.has(mark.type))
    return {
      label: `the ${mark.type} mark`,
      path: isSpecObject(node.mark) ? '/mark/type' : '/mark',
      suggestion: `Use one of ${[...PANEL_MARKS].join(', ')}, or facet the ${mark.type} chart on its own.`,
    };
  if (mark.mirror === true)
    return {
      label: 'mirrored bars',
      path: '/mark/mirror',
      suggestion: 'Remove mark.mirror, or facet the mirrored bars on their own.',
    };
  if (node.youDrawIt)
    return {
      label: 'youDrawIt',
      path: '/youDrawIt',
      suggestion: 'Remove youDrawIt, or use it on a line chart without panels.',
    };
  if (node.display === 'sparkline')
    return {
      label: 'the sparkline display',
      path: '/display',
      suggestion: 'Remove display or the facet channel.',
    };
  if (isSpecObject(node.labels) && node.labels.placement !== undefined)
    return {
      label: 'labels.placement',
      path: '/labels/placement',
      suggestion: 'Remove labels.placement, or facet the bars on their own.',
    };
  return undefined;
}

/** Check that every leaf splits into the same panels and that each panel can draw them all. */
export function validateLayerFacets(
  root: Input,
  leaves: ResolutionLeaf[],
  errors: ValidationError[],
): void {
  if (leaves.length < 2 || !leaves.some(splitOf)) return;
  const split = checkSplits(leaves);
  if (split) errors.push(split);
  for (const breakpoint of [undefined, 'compact', 'medium', 'full'] as const) {
    const side = checkSides(leaves, breakpoint);
    if (!side) continue;
    errors.push(side);
    break;
  }
  for (const { node, path } of treeNodes(root)) {
    const overrides = isSpecObject(node.overrides) ? Object.entries(node.overrides) : [];
    const authored: [string, Input][] = [
      [path, node],
      ...overrides.flatMap(([name, patch]): [string, Input][] =>
        isSpecObject(patch) ? [[path + jsonPointer('overrides', name), patch]] : [],
      ),
    ];
    for (const [owner, settings] of authored) {
      const unsupported = unsupportedSetting(settings);
      if (unsupported)
        errors.push({
          code: 'INVALID_VALUE',
          path: owner + unsupported.path,
          message: `Faceted layers cannot draw ${unsupported.label} (${owner || 'the root layer'}).`,
          suggestion: unsupported.suggestion,
        });
    }
  }
}
