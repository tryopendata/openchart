/** Map specs and valid lines layers shared by the lines validation test files. */

export const REGIONS = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      id: 'Alpha',
      properties: { name: 'Alpha' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-10, 0],
            [-5, 0],
            [-5, 5],
            [-10, 5],
            [-10, 0],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'Beta',
      properties: { name: 'Beta' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [5, 0],
            [10, 0],
            [10, 5],
            [5, 5],
            [5, 0],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      id: 'Gamma',
      properties: { name: 'Gamma' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [-2, 10],
            [3, 10],
            [3, 15],
            [-2, 15],
            [-2, 10],
          ],
        ],
      },
    },
  ],
};

export const FLOW_ROWS = [
  {
    id: 'a-b',
    from: 'Alpha',
    to: 'Beta',
    lon: -7.5,
    lat: 2.5,
    lon2: 7.5,
    lat2: 2.5,
    volume: 120,
    corridor: 'Eastbound',
  },
  {
    id: 'b-g',
    from: 'Beta',
    to: 'Gamma',
    lon: 7.5,
    lat: 2.5,
    lon2: 0.5,
    lat2: 12.5,
    volume: 45,
    corridor: 'Northbound',
  },
];

export function basemapLinesSpec(lines: unknown) {
  return {
    type: 'map',
    geo: { features: REGIONS, idField: 'name', projection: 'mercator' },
    data: [],
    encoding: {},
    lines,
  };
}

export function validFeatureLines(overrides: Record<string, unknown> = {}) {
  return {
    data: FLOW_ROWS,
    feature: { field: 'from', type: 'nominal' },
    feature2: { field: 'to', type: 'nominal' },
    ...overrides,
  };
}
