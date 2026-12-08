/**
 * Turns the boundaries a map spec carries, TopoJSON or GeoJSON, into the topology
 * the compiler draws, with ring winding repaired for d3-geo.
 */

import type { Topology } from 'topojson-specification';

/** How a boundary source is read. */
export interface MapTopologyOptions {
  /**
   * Property that identifies a feature. A GeoJSON feature with no top-level `id`
   * takes its id from this property, and from its position when the property is
   * missing too. Defaults to `'id'`.
   */
  idField?: string;
  /**
   * Reverse rings that are wound the wrong way for d3-geo, which would otherwise
   * cover the globe outside the region. Defaults to true; pass false for a polygon
   * that really is larger than a hemisphere.
   */
  rewind?: boolean;
}

/** A boundary source ready to draw. */
export interface ResolvedMapTopology {
  topology: Topology;
  /** Ids of the features that had a ring reversed, in source order. */
  rewound: Array<string | number>;
}

/**
 * Resolve a map's boundary source for the compiler. The result is remembered per
 * source object and options, so a map that re-renders converts its boundaries once.
 *
 * @throws {Error} When the source is not a TopoJSON Topology with at least one object,
 * or a GeoJSON FeatureCollection, Feature or geometry.
 */
export function resolveMapTopology(
  _features: unknown,
  _options: MapTopologyOptions = {},
): ResolvedMapTopology {
  throw new Error('not implemented');
}

/**
 * Convert map boundaries to the topology the engine draws: GeoJSON becomes a topology
 * whose shared borders are single arcs, and wrong-way rings are reversed. Pass the
 * result as `geo.features` to convert once for many renders.
 *
 * @throws {Error} When the source is not a TopoJSON Topology with at least one object,
 * or a GeoJSON FeatureCollection, Feature or geometry.
 */
export function toMapTopology(features: unknown, options: MapTopologyOptions = {}): Topology {
  return resolveMapTopology(features, options).topology;
}
