/**
 * Shared map fixtures for the compileGeoMap suites: a three-state TopoJSON and the default frame.
 */
/**
 * Minimal valid TopoJSON with three US states (California 06, Texas 48, New York 36).
 * The identity transform marks the topology as quantized, so each arc is delta-encoded:
 * the first point is absolute and later points are deltas. Without a transform, TopoJSON
 * reads every position as absolute and each triangle would stretch past longitude 0.
 */
export const MINI_TOPO = {
  type: 'Topology',
  transform: { scale: [1, 1], translate: [0, 0] },
  objects: {
    states: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', id: '06', properties: { name: 'California' }, arcs: [[0]] },
        { type: 'Polygon', id: '48', properties: { name: 'Texas' }, arcs: [[1]] },
        { type: 'Polygon', id: '36', properties: { name: 'New York' }, arcs: [[2]] },
      ],
    },
  },
  arcs: [
    // California (approximate): (-122,37) -> (-118,34) -> (-121,36) -> (-122,37)
    [
      [-122, 37],
      [4, -3],
      [-3, 2],
      [-1, 1],
    ],
    // Texas (approximate): (-100,31) -> (-94,30) -> (-97,26) -> (-100,31)
    [
      [-100, 31],
      [6, -1],
      [-3, -4],
      [-3, 5],
    ],
    // New York (approximate): (-74,41) -> (-73,40) -> (-76,42) -> (-74,41)
    [
      [-74, 41],
      [1, -1],
      [-3, 2],
      [2, -1],
    ],
  ],
};

/** The frame most map compile cases use. */
export const DEFAULT_OPTIONS = { width: 600, height: 400 };
