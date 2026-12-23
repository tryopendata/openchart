/**
 * Overlay coordinates written in the map's own `encoding`, which only describes regions. Works out
 * which layer they place, and says so when only the author can know.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import {
  type Channels,
  COORDINATES,
  conflictError,
  invalid,
  type Layer,
  layerChannels,
  members,
  object,
} from './geo-map-channel-conflict';

/** Channels that mean something in the map's own encoding, where they describe regions. */
const REGION_CHANNELS: readonly string[] = [
  'key',
  'color',
  'text',
  'textPriority',
  'tooltip',
  'time',
];

/** Channels for the second end of a flow, which points have no use for. */
const LINE_ENDS: readonly string[] = ['longitude2', 'latitude2', 'feature2'];

/** The layers a coordinate in the map's own encoding could belong to. Two means only the author knows. */
function coordinateLayers(name: string, spec: Channels, isFlow: boolean): Layer[] {
  if (name.endsWith('2')) return ['lines'];
  const points = object(spec.points);
  const lines = object(spec.lines) ?? (isFlow ? {} : undefined);
  const present: Array<[Layer, Channels]> = [];
  if (points) present.push(['points', points]);
  if (lines) present.push(['lines', lines]);
  const unplaced = present.filter(([, layer]) => layer[name] == null && layer.feature == null);
  const candidates = (unplaced.length ? unplaced : present).map(([layer]) => layer);
  return candidates.length ? candidates : ['points'];
}

/**
 * Move coordinates, and the overlay channels written with them, out of the map's own encoding.
 * Appends an error for each and records in `moved` where the author wrote it. Returns a corrected
 * copy, or `spec` itself when the encoding holds no coordinates.
 */
export function liftMapEncoding(
  spec: Channels,
  encoding: Channels,
  errors: ValidationError[],
  moved: Map<string, string>,
): Channels {
  const present = Object.keys(encoding).filter((name) => encoding[name] !== undefined);
  const coordinates = present.filter((name) => COORDINATES.includes(name));
  if (!coordinates.length) return spec;

  const isFlow = present.some((name) => LINE_ENDS.includes(name));
  const targets = new Map(
    coordinates.map((name) => [name, coordinateLayers(name, spec, isFlow)] as const),
  );
  // Channels beside the coordinates go with them only when every coordinate has the same layer.
  const [layer, ...others] = new Set([...targets.values()].flat());
  if (!others.length) {
    // Without a region key or an authored layer, the shared channels can only describe the overlay.
    // Without region rows that holds for all but labels, which can name a basemap property.
    const noRegions = Array.isArray(spec.data) && spec.data.length === 0;
    const ownsAll = !object(spec[layer]) && encoding.key === undefined;
    const describesRegions = (name: string) =>
      REGION_CHANNELS.includes(name) &&
      !ownsAll &&
      (!noRegions || name === 'text' || name === 'textPriority');
    for (const name of present)
      if (layerChannels(layer).includes(name) && !describesRegions(name))
        targets.set(name, [layer]);
  }

  const lifted: Record<Layer, Channels> = { points: {}, lines: {} };
  /** An ambiguous coordinate goes on both layers, so neither is also reported as incomplete. */
  const guessed: Record<Layer, Channels> = { points: {}, lines: {} };
  const report: Array<[name: string, layer: Layer]> = [];
  for (const [name, [only, second]] of targets) {
    const path = jsonPointer('encoding', name);
    const flat = object(spec[only]) ?? {};
    const conflict = second ? undefined : conflictError(only, flat, ['encoding'], name, encoding);
    if (second) {
      for (const candidate of [only, second])
        if (object(spec[candidate])?.[name] == null) guessed[candidate][name] = encoding[name];
      errors.push(
        invalid(
          path,
          `encoding.${name} could belong to points or lines. The map's own encoding only describes regions`,
          `Delete encoding.${name} and set on the layer it places, points or lines: ${members({ [name]: encoding[name] })}`,
        ),
      );
    } else if (conflict) errors.push(conflict);
    else if (flat[name] != null)
      errors.push(
        invalid(
          path,
          `encoding.${name} repeats ${only}.${name}. The map's own encoding only describes regions`,
          `Delete encoding.${name}.`,
        ),
      );
    else {
      lifted[only][name] = encoding[name];
      moved.set(jsonPointer(only, name), path);
      report.push([name, only]);
    }
  }
  const stays = present.filter((name) => REGION_CHANNELS.includes(name) && !targets.has(name));
  for (const [name, only] of report) {
    // A region channel is valid where it is, and encoding.shape already has an error of its own.
    if (REGION_CHANNELS.includes(name) || name === 'shape') continue;
    const remove = `Delete ${Object.keys(lifted[only])
      .map((key) => `encoding.${key}`)
      .join(', ')}`;
    const left = stays.filter((key) => layerChannels(only).includes(key));
    const note = left.length
      ? `Move ${left.map((key) => `encoding.${key}`).join(', ')} too if meant for ${only}. `
      : '';
    errors.push(
      invalid(
        jsonPointer('encoding', name),
        `encoding.${name} belongs on ${only}. The map's own encoding only describes regions`,
        object(spec[only])
          ? `${note}${remove} and set on ${only}: ${members(lifted[only])}`
          : `${note}${remove}, put the rows holding these fields in ${only}.data, and add to the map: ${members({ [only]: { data: [], ...lifted[only] } })}`,
      ),
    );
  }

  const corrected: Channels = {
    ...spec,
    encoding: Object.fromEntries(Object.entries(encoding).filter(([name]) => !targets.has(name))),
  };
  for (const only of ['points', 'lines'] as const) {
    const placed = { ...guessed[only], ...lifted[only] };
    if (!Object.keys(placed).length) continue;
    const authored = object(spec[only]);
    corrected[only] = { ...(authored ?? { data: spec.data }), ...placed };
    for (const name of Object.keys(guessed[only]))
      moved.set(jsonPointer(only, name), jsonPointer('encoding', name));
    if (!authored) moved.set(jsonPointer(only, 'data'), '/data');
  }
  return corrected;
}
