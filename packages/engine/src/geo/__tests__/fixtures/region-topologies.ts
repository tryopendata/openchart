/**
 * Small unquantized topologies of rectangular regions, for projection tests.
 * Rings are wound clockwise, the d3-geo convention for a polygon's exterior.
 */

export interface RegionBox {
  id: string;
  name: string;
  west: number;
  south: number;
  east: number;
  north: number;
}

/** A clockwise ring around a longitude/latitude box. */
export function boxRing(box: Pick<RegionBox, 'west' | 'south' | 'east' | 'north'>): number[][] {
  const { west, south, east, north } = box;
  return [
    [west, south],
    [west, north],
    [east, north],
    [east, south],
    [west, south],
  ];
}

/** A GeoJSON polygon around a longitude/latitude box. */
export function boxPolygon(box: Pick<RegionBox, 'west' | 'south' | 'east' | 'north'>) {
  return { type: 'Polygon' as const, coordinates: [boxRing(box)] };
}

/** A topology with one polygon per box, each on its own arc, and a bbox. */
export function regionTopology(boxes: RegionBox[]) {
  return {
    type: 'Topology' as const,
    bbox: [
      Math.min(...boxes.map((box) => box.west)),
      Math.min(...boxes.map((box) => box.south)),
      Math.max(...boxes.map((box) => box.east)),
      Math.max(...boxes.map((box) => box.north)),
    ],
    objects: {
      regions: {
        type: 'GeometryCollection' as const,
        geometries: boxes.map((box, index) => ({
          type: 'Polygon' as const,
          id: box.id,
          properties: { name: box.name },
          arcs: [[index]],
        })),
      },
    },
    arcs: boxes.map(boxRing),
  };
}

export const FRANCE: RegionBox = {
  id: 'FR',
  name: 'France',
  west: -5,
  south: 42,
  east: 8,
  north: 51,
};
export const GERMANY: RegionBox = {
  id: 'DE',
  name: 'Germany',
  west: 6,
  south: 47,
  east: 15,
  north: 55,
};
export const POLAND: RegionBox = {
  id: 'PL',
  name: 'Poland',
  west: 14,
  south: 49,
  east: 24,
  north: 55,
};
export const ECUADOR: RegionBox = {
  id: 'EC',
  name: 'Ecuador',
  west: -81,
  south: -5,
  east: -75,
  north: 1.5,
};
export const CALIFORNIA: RegionBox = {
  id: '06',
  name: 'California',
  west: -122,
  south: 34,
  east: -118,
  north: 37,
};
export const TEXAS: RegionBox = {
  id: '48',
  name: 'Texas',
  west: -100,
  south: 26,
  east: -94,
  north: 31,
};
export const NEW_YORK: RegionBox = {
  id: '36',
  name: 'New York',
  west: -76,
  south: 40,
  east: -73,
  north: 42,
};

export const EUROPE_TOPO = regionTopology([FRANCE, GERMANY, POLAND]);
export const ECUADOR_TOPO = regionTopology([ECUADOR]);
export const US_TOPO = regionTopology([CALIFORNIA, TEXAS, NEW_YORK]);

/** Every number in an SVG path string. */
export function pathNumbers(path: string): number[] {
  return (path.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? []).map(Number);
}
