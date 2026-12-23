/**
 * `inspectSpec`: what an authored chart or layer document resolves to, before layout.
 *
 * The compiler's own steps do the resolving: layer flattening, breakpoint merging, shorthand
 * expansion and type inference. This module lines their output up with the authored document.
 */
import {
  type Breakpoint,
  type ChartSpecOverride,
  getBreakpoint,
  jsonPointer,
  type LayerSpec,
  type MarkDef,
  resolveMarkType,
} from '@opendata-ai/openchart-core';
import { normalizeCheckedChart } from '../compiler/chart-kind';
import {
  inheritLayer,
  type LayerScope,
  LEAF_ORIGIN,
  type LeafOrigin,
} from '../compiler/layer-scope';
import { flattenForLayout } from '../compiler/normalize';
import { type Columns, sourceColumns } from '../transforms/columns';
import { effectiveChannels } from './breakpoint-overrides';
import { type Channel, channelFields, inspectFields, inspectTransforms } from './inspect-columns';
import { inspectErrors, inspectionFailure } from './inspect-errors';
import {
  type ChannelSources,
  channelOrigins,
  isRecord,
  markOrigins,
  propertyPaths,
  type Source,
} from './inspect-origins';
import { snapshot } from './inspect-snapshot';
import type {
  InspectedChannels,
  InspectedChart,
  InspectedNode,
  InspectedOverride,
  InspectOptions,
  InspectResult,
} from './inspect-types';
import { applySpecSize } from './prepare';
import { expandLayerDocument, planChart } from './spec-sugar';

type Input = Record<string, unknown>;

interface Context {
  root: Input;
  options: InspectOptions;
  /** Leaf charts with inherited properties applied, by pointer. */
  leaves: Map<string, object>;
  /** Column evidence for each row array, so layers that share rows scan them once. */
  columns: Map<unknown, Columns>;
}

function requestedBreakpoint(leaf: object, { root, options }: Context): Breakpoint | undefined {
  const { width, breakpoint } = options;
  if (width === undefined && breakpoint === undefined) return undefined;
  // An authored width, on the figure or on this leaf, is the width the leaf is drawn at.
  const container = { width: width ?? Number.NaN, height: 0 };
  const sized = applySpecSize(leaf, applySpecSize(root, container));
  return Number.isNaN(sized.width) ? breakpoint : getBreakpoint(sized.width);
}

function overridePointers(patch: Input, pointer: string): string[] {
  return Object.entries(patch).flatMap(([section, value]) => {
    if (value === undefined) return [];
    const base = pointer + jsonPointer(section);
    if (!isRecord(value) || !Object.keys(value).length) return [base];
    if (section !== 'encoding') return Object.keys(value).map((key) => base + jsonPointer(key));
    return Object.entries(value).flatMap(([channel, definition]) =>
      isRecord(definition)
        ? propertyPaths(definition).map((path) => base + jsonPointer(channel, ...path))
        : [base + jsonPointer(channel)],
    );
  });
}

function inspectOverrides(leaf: Input, pointer: string): InspectedOverride[] {
  if (!isRecord(leaf.overrides)) return [];
  return Object.entries(leaf.overrides).flatMap(([breakpoint, patch]) => {
    if (!isRecord(patch)) return [];
    const at = pointer + jsonPointer('overrides', breakpoint);
    return [
      {
        breakpoint: breakpoint as Breakpoint,
        pointer: at,
        patch: snapshot(patch) as ChartSpecOverride,
        pointers: overridePointers(patch, at),
      },
    ];
  });
}

/** Find the authored objects behind a channel: the active patch, then the nearest layer. */
function channelSourcesFor(
  leaf: Input,
  scope: LayerScope,
  pointer: string,
  breakpoint: Breakpoint | undefined,
): (channel: string) => ChannelSources {
  const overrides = leaf.overrides as Record<string, Input | undefined> | undefined;
  const patches = breakpoint && (overrides?.[breakpoint]?.encoding as Input | undefined);
  const authoredSources = (channel: string): Source[] | undefined => {
    const author = scope.channels.get(channel);
    const value = scope.encoding?.[channel];
    if (author === undefined || value == null) return undefined;
    const path = jsonPointer('encoding', channel);
    const base = { value, pointer: author + path };
    return patches && isRecord(patches[channel])
      ? [
          {
            value: patches[channel],
            pointer: pointer + jsonPointer('overrides', breakpoint) + path,
          },
          base,
        ]
      : [base];
  };
  return (channel) => {
    // Layout reads an arc's `theta` as `y`, and a histogram's bin edges as `x` and `x2`.
    const input = { y: 'theta', x2: 'x' }[channel];
    const own = authoredSources(channel);
    const sources = own ?? (input ? authoredSources(input) : undefined) ?? [];
    return {
      sources,
      owner: sources.at(-1)?.pointer ?? `${pointer}/mark`,
      generated: !own && channel === 'x2',
    };
  };
}

function inspectChart(
  authored: Input,
  scope: LayerScope,
  pointer: string,
  context: Context,
): InspectedChart {
  const leaf = context.leaves.get(pointer) ?? authored;
  const breakpoint = requestedBreakpoint(leaf, context);
  const { effective } = effectiveChannels(leaf as Input, breakpoint);
  const { expandedSpec } = planChart(effective, []);
  const { spec: chart, expanded } = normalizeCheckedChart(expandedSpec);

  const sourcesFor = channelSourcesFor(authored, scope, pointer, breakpoint);
  const channels = Object.entries(chart.encoding).flatMap(([name, definition]): Channel[] =>
    definition === undefined
      ? []
      : [
          [
            name,
            {
              definition: snapshot(definition),
              origins: channelOrigins(definition, sourcesFor(name)),
            },
          ],
        ],
  );
  const mark = { value: authored.mark, pointer: `${pointer}/mark` };
  const fields = channelFields(channels);
  const transforms = inspectTransforms(
    expanded.transform ?? [],
    scope.transformPaths,
    fields,
    mark.pointer,
  );
  const wrapper = isRecord(scope.data) ? '/data/values' : '/data';
  const rows = (scope.dataPath ?? pointer) + wrapper;
  let columns = context.columns.get(chart.data);
  if (!columns) {
    columns = sourceColumns(chart.data);
    context.columns.set(chart.data, columns);
  }

  return {
    kind: 'chart',
    pointer,
    data: { pointer: rows, count: chart.data.length },
    mark: {
      authored: resolveMarkType(authored.mark as MarkDef),
      definition: snapshot(chart.markDef),
      origins: markOrigins(chart.markDef, mark, (channel) => sourcesFor(channel).sources),
    },
    channels: Object.fromEntries(channels) as InspectedChannels,
    fields: inspectFields(fields.keys(), columns, transforms, rows),
    transforms,
    ...(breakpoint ? { breakpoint } : { overrides: inspectOverrides(authored, pointer) }),
  };
}

function inspectNode(
  node: Input,
  parent: LayerScope | undefined,
  pointer: string,
  context: Context,
): InspectedNode {
  const scope = inheritLayer(parent, node, pointer);
  if (!Array.isArray(node.layer)) return inspectChart(node, scope, pointer, context);
  const children = node.layer.map((child, index) =>
    inspectNode(child, scope, pointer + jsonPointer('layer', index), context),
  );
  return { kind: 'layer', pointer, children };
}

/** Apply inheritance as a layered compile does, keyed by each leaf's pointer. */
function flattenedLeaves(spec: Input): Map<string, object> {
  if (!Array.isArray(spec.layer)) return new Map();
  const leaves = flattenForLayout(expandLayerDocument(spec, []) as unknown as LayerSpec);
  return new Map(
    leaves.map((leaf) => [
      (leaf as unknown as { [LEAF_ORIGIN]: LeafOrigin })[LEAF_ORIGIN].path,
      leaf,
    ]),
  );
}

/**
 * Inspect what a chart or layer document resolves to: every leaf in authored order, with its
 * effective channels, mark, transforms and columns, and a JSON Pointer to the authored source of
 * each. The result is plain JSON. It counts the source rows and never copies them.
 *
 * Without a size, channels are the base ones and `overrides` lists each breakpoint's patch. With
 * `width` or `breakpoint`, the matching patch is merged into one effective set.
 *
 * Values are the ones the compiler takes into layout. Scale domains fitted to the data, sorted
 * category lists and theme colors are resolved later and don't appear. Errors that depend on
 * transformed rows are reported by `compileChart`, because no transform runs here.
 *
 * Tables, maps, graphs, sankeys, tile maps, bar lists and races have no layers or inherited
 * channels, so they return an error.
 *
 * @param input - An authored document. It is never modified.
 * @param options - The size to resolve breakpoint overrides for.
 * @returns The tree, or the errors `validateSpec` reports for the document. Never throws.
 */
export function inspectSpec(input: unknown, options: InspectOptions = {}): InspectResult {
  try {
    const errors = inspectErrors(input, options);
    if (errors.length) return { valid: false, errors, root: null };
    const root = input as Input;
    const context = { root, options, leaves: flattenedLeaves(root), columns: new Map() };
    return { valid: true, errors: [], root: inspectNode(root, undefined, '', context) };
  } catch (error) {
    return { valid: false, errors: [inspectionFailure(error)], root: null };
  }
}
