/**
 * Shared fixtures for the flow line compile suites: field channels, inline and atlas
 * geographies, the placement warning shape, and an identity map with islands in two corners.
 */
import type { GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
/** The frame most flow line compile cases use. */
export const options = { width: 800, height: 500 };
/** A nominal channel on the named field. */
export const channel = (field: string) => ({ field, type: 'nominal' as const });
/** A quantitative channel on the named field. */
export const measure = (field: string) => ({ field, type: 'quantitative' as const });
/** Line ends joined to boundary features by from and to keys. */
export const featureEnds = { feature: channel('from'), feature2: channel('to') };
/** Line ends given as x, y to x2, y2 coordinates. */
export const coordinateEnds = {
  longitude: measure('x'),
  latitude: measure('y'),
  longitude2: measure('x2'),
  latitude2: measure('y2'),
};
/** The row key channel most cases author. */
export const key = channel('id');
/** An Alaska inset placed at the bottom left of a United States map. */
export const alaska = {
  id: 'alaska',
  label: 'Alaska',
  featureIds: ['02'],
  placement: 'bottom-left',
  width: 150,
} as const;

export function square(id: string, x: number): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, 0],
          [x, 10],
          [x + 10, 10],
          [x + 10, 0],
          [x, 0],
        ],
      ],
    },
  };
}

export const boundaries: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [square('A', 0), square('B', 40)],
};
/** Two 10 by 10 squares, A and B, drawn with the identity projection. */
export const inlineGeo: GeoMapSpec['geo'] = { features: boundaries, projection: 'identity' };
/** The United States atlas under albersUsa. */
export const stateGeo: GeoMapSpec['geo'] = {
  features: states,
  objectKey: 'states',
  projection: 'albersUsa',
};

/** A lines-only map of the given layer. */
export function spec(lines: GeoMapLinesLayer, geo = inlineGeo): GeoMapSpec {
  return { type: 'map', data: [], encoding: {}, geo, lines };
}

/** The UNPLACED_LINES warning naming at most five of the keys. */
export const warning = (keys: string[]) => ({
  code: 'UNPLACED_LINES',
  message: `${keys.length} flow line row(s) could not be drawn. Keys: ${keys.slice(0, 5).join(', ')}${keys.length > 5 ? ` (and ${keys.length - 5} more)` : ''}.`,
  context: { count: keys.length, keys: keys.slice(0, 5) },
});

/** The numbers of an SVG path made of M, C and L commands, in order. */
export const pathCoordinates = (path: string) =>
  path
    .split(/[MCLZ\s]+/)
    .filter(Boolean)
    .map(Number);

/** The layout sweep the layout geometry rules require: 330, 360 and 680 px at 12 and 14 px ticks. */
export const layoutSweep = [330, 360, 680].flatMap((width) =>
  [12, 14].map((axisTick) => ({ width, axisTick })),
);
/** A quantitative channel on the named field, in the corner-island cases' spelling. */
export const quantitativeField = (name: string) => ({ type: 'quantitative' as const, field: name });
/** Coordinate line ends on x, y, x2 and y2. */
export const coordinateFieldEnds = {
  longitude: quantitativeField('x'),
  latitude: quantitativeField('y'),
  longitude2: quantitativeField('x2'),
  latitude2: quantitativeField('y2'),
};

/** Two 10 by 10 islands, one at the top right and one at the bottom left of a 100 by 100 plane. */
export const cornerIslandFeatures: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'top-right',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [90, 0],
            [100, 0],
            [100, 10],
            [90, 10],
            [90, 0],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'bottom-left',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 90],
            [10, 90],
            [10, 100],
            [0, 100],
            [0, 90],
          ],
        ],
      },
    },
  ],
};
/** A lines-free identity map of the corner islands. */
export const cornerIslandMap: GeoMapSpec = {
  type: 'map',
  data: [],
  encoding: {},
  geo: { features: cornerIslandFeatures, projection: 'identity' },
};
