/**
 * Check `legend.orient`, the authoring alias of `legend.position`, where it was written. A layer's
 * own `legend` takes only `position`: Vega-Lite has no such block, and one layer rarely decides
 * where a shared key goes.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { LEGEND_ORIENTS, mapLegends } from '../../compile/legend-orient';
import { describeValue } from '../authored/issues';
import type { ValidationError } from '../types';
import { isSpecObject } from './collect';

type Input = Record<string, unknown>;

const CORNERS: readonly unknown[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const CHOICES = 'Use legend.position: "top", "right" or "bottom".';

/** An unsupported placement, located at the property the author wrote. */
export function invalid(path: string, message: string, suggestion: string): ValidationError {
  return { code: 'INVALID_VALUE', path, message, suggestion };
}

function unsupportedOrient(orient: string, path: string, map: boolean): ValidationError {
  const value = describeValue(orient);
  if (orient === 'inline')
    return invalid(path, 'legend.orient has no "inline" direction.', 'Use position: "inline".');
  if (!CORNERS.includes(orient))
    return invalid(
      path,
      `legend.orient ${value} has no matching placement.`,
      `${CHOICES} legend.offset moves the legend from there.`,
    );
  if (map)
    return invalid(
      path,
      `legend.orient ${value} is not supported on maps.`,
      `${CHOICES} To float the point key inside the map, use position: "top-left".`,
    );
  return invalid(
    path,
    `legend.orient ${value} draws the legend inside the plot, which charts do not support.`,
    `${CHOICES} For a column beside the plot aligned to its lower edge, use position: "bottom-right".`,
  );
}

/** The error in one legend's own `orient`. A value of the wrong type is left to the grammar. */
function orientError(legend: Input, path: string, map = false): ValidationError | undefined {
  const { orient, position } = legend;
  if (typeof orient !== 'string') return undefined;
  if (!LEGEND_ORIENTS.includes(orient)) return unsupportedOrient(orient, `${path}/orient`, map);
  if (typeof position !== 'string' || position === orient) return undefined;
  return invalid(
    `${path}/orient`,
    `The legend sets position ${describeValue(position)} and orient ${describeValue(orient)}.`,
    `Delete orient to keep ${describeValue(position)}, or write position: ${describeValue(orient)} alone.`,
  );
}

/** The error in an `orient` written on a layer or its override, rather than on a channel. */
function layerOrientError(path: string, group: boolean): ValidationError {
  return group
    ? invalid(
        `${path}/orient`,
        'A nested layer group does not place a legend.',
        'Set legend.position on the figure or on one of the layers.',
      )
    : invalid(
        `${path}/orient`,
        "A layer's legend settings take position, not orient.",
        'Set legend.position on the figure, or on this layer when it owns the key.',
      );
}

/**
 * Copy a chart document for the semantic checks with each `orient` readable as `position`, and
 * report the ones that are wrong on their own. The copy keeps `orient` beside `position`, so a
 * merged legend still shows which spelling won. Requires layers that do not contain themselves.
 *
 * @param aliased Collects the pointer of each legend placed by `orient` alone.
 */
export function readLegendOrients(
  spec: Input,
  errors: ValidationError[],
  aliased: Set<string>,
  prefix = '',
): Input {
  const out = mapLegends(spec, prefix, (legend, path) => {
    const { orient, position } = legend;
    // An override that sets neither spelling keeps the inherited one.
    if (orient === undefined && position === undefined) return legend;
    let error = orientError(legend, path);
    if (!error && prefix && orient !== undefined && !path.startsWith(`${prefix}/encoding/`))
      error = layerOrientError(path, Array.isArray(spec.layer));
    if (error) errors.push(error);
    if (error || typeof orient !== 'string') return { ...legend, orient: undefined };
    if (position === undefined) aliased.add(path);
    return { ...legend, position: orient };
  });
  if (!Array.isArray(spec.layer)) return out;
  const layer = spec.layer.map((child: unknown, index: number) =>
    isSpecObject(child)
      ? readLegendOrients(child, errors, aliased, prefix + jsonPointer('layer', index))
      : child,
  );
  return { ...out, layer };
}

/** Name the property the author wrote in an error about a legend placed by `orient`. */
export function authoredLegendPath(path: string, aliased: ReadonlySet<string>): string {
  const owner = path.slice(0, path.lastIndexOf('/'));
  return aliased.has(owner) && path === `${owner}/position` ? `${owner}/orient` : path;
}

/** Where a typed family can draw its legend. */
export interface FamilyLegend {
  /** The placements it draws; empty when it has no figure legend. */
  placements: readonly string[];
  /** Where a legend with one placement always is, for an `orient` that asks for another. */
  fixed?: string;
  map?: boolean;
}

/**
 * Check every `orient` in a sankey, map, tile map, bar list or race. Only the figure legend
 * takes a placement there. Tolerates malformed input, so it can explain a failed grammar check.
 */
export function validateFamilyOrients(
  spec: Input,
  errors: ValidationError[],
  family: FamilyLegend,
): void {
  const { placements, fixed = '', map } = family;
  if (placements.length && isSpecObject(spec.legend)) {
    const { orient } = spec.legend;
    const error = orientError(spec.legend, '/legend', map);
    if (error) errors.push(error);
    else if (typeof orient === 'string' && !placements.includes(orient))
      errors.push(
        invalid('/legend/orient', fixed, `Remove orient, or use ${describeValue(placements[0])}.`),
      );
  }
  const check = (channel: unknown, path: string) => {
    if (!isSpecObject(channel) || !isSpecObject(channel.legend)) return;
    if (channel.legend.orient === undefined) return;
    errors.push(
      invalid(
        `${path}/legend/orient`,
        'This channel does not place a legend.',
        placements.length > 1 ? 'Set legend.position on the figure.' : 'Remove orient.',
      ),
    );
  };
  for (const section of ['encoding', 'points', 'lines']) {
    const channels = spec[section];
    if (!isSpecObject(channels)) continue;
    for (const [name, channel] of Object.entries(channels)) {
      const path = jsonPointer(section, name);
      // Tooltips can list several channels; `points.data` and `lines.data` hold rows.
      if (name === 'tooltip' && Array.isArray(channel))
        channel.forEach((entry, index) => {
          check(entry, path + jsonPointer(index));
        });
      else if (name !== 'data') check(channel, path);
    }
  }
}
