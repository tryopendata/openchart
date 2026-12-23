/**
 * Map overlay channels written where a chart author expects them: nested in `points.encoding` or
 * `lines.encoding`, or coordinates in the map's own `encoding`. Overlays read their channels
 * directly from the layer, so each mistake gets a targeted error whose suggestion is the author's
 * own channels in the flat form.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import {
  type Channels,
  conflictError,
  invalid,
  type Layer,
  layerChannels,
  members,
  object,
} from './geo-map-channel-conflict';
import { liftMapEncoding } from './geo-map-encoding-coordinates';

/** The errors for misplaced overlay channels, and the document they were meant to be. */
export interface MisplacedOverlayChannels {
  readonly errors: ValidationError[];
  /** A copy of the spec with each unambiguous channel on its layer. The input is not modified. */
  readonly corrected: Channels;
  /** Map a JSON Pointer into `corrected` back to where the author wrote the value. */
  readonly authoredPath: (path: string) => string;
}

/** Lift `points.encoding` or `lines.encoding` onto its layer. */
function liftNested(
  layer: Layer,
  { encoding, ...flat }: Channels,
  errors: ValidationError[],
  moved: Map<string, string>,
): Channels {
  const nested = encoding as Channels;
  const lifted: Channels = {};
  const rows: Channels = {};
  const unknown: string[] = [];
  const conflicts: ValidationError[] = [];
  for (const name of Object.keys(nested)) {
    if (nested[name] === undefined) continue;
    if (name === 'data' && flat.data === undefined) {
      rows.data = nested.data;
      moved.set(jsonPointer(layer, 'data'), jsonPointer(layer, 'encoding', 'data'));
      continue;
    }
    if (!layerChannels(layer).includes(name)) {
      unknown.push(name);
      continue;
    }
    const conflict = conflictError(layer, flat, [layer, 'encoding'], name, nested);
    if (conflict) conflicts.push(conflict);
    else if (flat[name] == null) {
      lifted[name] = nested[name];
      moved.set(jsonPointer(layer, name), jsonPointer(layer, 'encoding', name));
    }
  }
  const paste = members(lifted);
  const notes = [
    ...('data' in rows ? [`Move ${layer}.encoding.data to ${layer}.data.`] : []),
    ...(unknown.length ? [`Drop ${unknown.join(', ')}: ${layer} has no such channel.`] : []),
    ...(conflicts.length ? [`Choose a value for each channel ${layer} also sets.`] : []),
    paste ? `Delete ${layer}.encoding and set on ${layer}: ${paste}` : `Delete ${layer}.encoding.`,
  ];
  errors.push(
    invalid(
      jsonPointer(layer, 'encoding'),
      `${layer} has no "encoding" object. Its channels sit directly on ${layer}, beside ${layer}.data`,
      notes.join(' '),
    ),
    ...conflicts,
  );
  return { ...flat, ...rows, ...lifted };
}

/**
 * Find overlay channels nested in a layer's `encoding` or written in the map's own `encoding`.
 * Returns undefined when there are none. A channel that contradicts one already on its layer is
 * reported with both values and left out of `corrected`.
 */
export function findMisplacedOverlayChannels(spec: Channels): MisplacedOverlayChannels | undefined {
  const errors: ValidationError[] = [];
  const moved = new Map<string, string>();
  let corrected = spec;
  for (const layer of ['points', 'lines'] as const) {
    const authored = object(spec[layer]);
    if (authored && object(authored.encoding))
      corrected = { ...corrected, [layer]: liftNested(layer, authored, errors, moved) };
  }
  const encoding = object(spec.encoding);
  if (encoding) corrected = liftMapEncoding(corrected, encoding, errors, moved);
  if (!errors.length) return undefined;

  return {
    errors,
    corrected,
    authoredPath: (path) => {
      for (const [flat, authored] of moved)
        if (path === flat || path.startsWith(`${flat}/`))
          return `${authored}${path.slice(flat.length)}`;
      return path;
    },
  };
}
