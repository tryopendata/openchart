/**
 * `legend.orient` is an authoring alias of `legend.position`. It is rewritten here, before
 * breakpoint overrides and channel legends merge, so layout code only reads `position`.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';

type Input = Record<string, unknown>;

/** The placements `orient` and `position` share. */
export const LEGEND_ORIENTS: readonly unknown[] = ['top', 'right', 'bottom'];

function isObject(value: unknown): value is Input {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Rewrite one legend's `orient` as `position`. An unsupported or contradictory `orient` stays
 * in place for validation to report.
 */
export function legendPosition<T>(legend: T): T {
  if (!isObject(legend) || !LEGEND_ORIENTS.includes(legend.orient)) return legend;
  const { orient, ...rest } = legend;
  if (rest.position !== undefined && rest.position !== orient) return legend;
  return { ...rest, position: orient } as T;
}

function mapEntries(input: unknown, rewrite: (entry: Input, key: string) => Input): unknown {
  if (!isObject(input)) return input;
  let out = input;
  for (const [key, entry] of Object.entries(input)) {
    if (!isObject(entry)) continue;
    const next = rewrite(entry, key);
    if (next !== entry) out = { ...out, [key]: next };
  }
  return out;
}

/**
 * Rewrite every legend one chart or layer node authors: the figure's, each channel's and each
 * breakpoint override's. Children in `layer` are left to the caller. Returns the same node when
 * nothing changes.
 */
export function mapLegends(
  node: Input,
  path: string,
  rewrite: (legend: Input, path: string) => Input,
): Input {
  const at = (owner: Input, ownerPath: string): Input => {
    if (!isObject(owner.legend)) return owner;
    const legend = rewrite(owner.legend, `${ownerPath}/legend`);
    return legend === owner.legend ? owner : { ...owner, legend };
  };
  let out = at(node, path);
  for (const section of ['encoding', 'overrides']) {
    const next = mapEntries(node[section], (entry, key) =>
      at(entry, path + jsonPointer(section, key)),
    );
    if (next !== node[section]) out = { ...out, [section]: next };
  }
  return out;
}

/** Rewrite each supported `orient` on one chart or layer node as `position`. */
export function expandLegendOrient(node: Input): Input {
  return mapLegends(node, '', legendPosition);
}
