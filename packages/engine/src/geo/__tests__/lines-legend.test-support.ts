/**
 * Shared fixtures for the flow line key suites: a three-route state layer, station points,
 * inline square maps and box geometry helpers.
 */
import type {
  EncodingChannel,
  GeoMapLayout,
  GeoMapLinesLayer,
  GeoMapSpec,
  Rect,
} from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
/** The frame most line key cases compile at. */
export const viewport = { width: 680, height: 560 };
/** A nominal channel on the named field. */
export const nominal = (field: string): EncodingChannel => ({ field, type: 'nominal' });
/** A quantitative channel on the named field. */
export const quantitative = (field: string): EncodingChannel => ({ field, type: 'quantitative' });
/** Three routes between California, Texas and New York, one of them zero volume. */
export const lineRows = [
  { from: '06', to: '48', volume: 0, kind: 'Domestic', rate: 10 },
  { from: '48', to: '36', volume: 50, kind: 'Domestic', rate: 20 },
  { from: '36', to: '06', volume: 100, kind: 'International', rate: 40 },
];
/** A sized, colored straight-line layer over the route rows. */
export const lines: GeoMapLinesLayer = {
  data: lineRows,
  feature: nominal('from'),
  feature2: nominal('to'),
  curve: 'straight',
  size: { ...quantitative('volume'), title: 'Trips' },
  color: {
    ...nominal('kind'),
    title: 'Route type',
    scale: { range: ['#165582', '#903c69'] },
  },
};
/** A station on each route end, colored by kind. */
export const points: NonNullable<GeoMapSpec['points']> = {
  data: [
    { state: '06', kind: 'Origin', rate: 1 },
    { state: '48', kind: 'Hub', rate: 3 },
    { state: '36', kind: 'Destination', rate: 5 },
  ],
  feature: nominal('state'),
  color: { ...nominal('kind'), title: 'Stations' },
};
/** The United States atlas under albersUsa with the route layer. */
export const stateMap: GeoMapSpec = {
  type: 'map',
  geo: { features: states, objectKey: 'states', projection: 'albersUsa' },
  data: [],
  encoding: {},
  lines,
};

/** An axis-aligned square boundary feature. */
export function square(
  id: string,
  x: number,
  width: number,
  height: number,
  y = 0,
): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: {},
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, y],
          [x, y + height],
          [x + width, y + height],
          [x + width, y],
          [x, y],
        ],
      ],
    },
  };
}

/** Two side-by-side squares of the given height, with every route running from one to the other. */
export function inlineMap(height: number): GeoMapSpec {
  return {
    ...stateMap,
    geo: {
      projection: 'identity',
      features: {
        type: 'FeatureCollection',
        features: [square('06', 0, 50, height), square('48', 50, 50, height)],
      },
    },
    lines: {
      ...lines,
      color: undefined,
      data: lineRows.map((row) => ({ ...row, from: '06', to: '48' })),
    },
  };
}

/** The three line keys of a layout, in size, categorical, continuous order. */
export const allLineKeys = (layout: GeoMapLayout) => [
  layout.lineSizeLegend,
  layout.lineCategoricalLegend,
  layout.lineContinuousLegend,
];
/** The bottom edge of a box. */
export const bottom = (box: Rect) => box.y + box.height;
/** The right edge of a box. */
export const right = (box: Rect) => box.x + box.width;
/** Whether two boxes overlap with positive area. */
export const overlaps = (a: Rect, b: Rect) =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
/** A box from map-area coordinates moved into SVG coordinates. */
export const inSvg = (layout: GeoMapLayout, box: Rect) => ({
  ...box,
  x: box.x + layout.area.x,
  y: box.y + layout.area.y,
});

/** The layout sweep: 330, 360 and 680 px at 12 and 14 px ticks. */
export const overlaySweep = [330, 360, 680].flatMap((width) =>
  [12, 14].map((axisTick) => ({ width, axisTick })),
);
