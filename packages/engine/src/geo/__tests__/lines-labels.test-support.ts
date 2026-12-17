/**
 * Shared fixtures for the line label suites: field channels, a planar flow map, label
 * inventory records and distances between labels and painted geometry.
 */
import type { GeoMapLineMark, GeoMapSpec, Point, Rect } from '@opendata-ai/openchart-core';
import { segmentClearsBox, segmentDistance } from '../label-geometry';
import { flowPathEnd } from '../line-geometry';
/** A quantitative channel on the named field. */
export const quantitative = (field: string) => ({ field, type: 'quantitative' as const });
/** A nominal channel on the named field. */
export const nominal = (field: string) => ({ field, type: 'nominal' as const });
/** The frame most line label cases compile at. */
export const options = { width: 680, height: 420 };

/** The painted tip of a line: its arrowhead point, or the end of its centerline. */
export function tip(mark: GeoMapLineMark) {
  return mark.head?.[1] ?? flowPathEnd(mark.centerline)!.tip;
}

/** Whether two boxes overlap with positive area. */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

/** Distance from a point to the nearest edge of a box, zero inside it. */
export function distanceToBox(point: { x: number; y: number }, box: Rect): number {
  return Math.hypot(
    Math.max(0, box.x - point.x, point.x - box.x - box.width),
    Math.max(0, box.y - point.y, point.y - box.y - box.height),
  );
}

/** The inventory record the overlay keeps for one line label. */
export function inventoryEntry(key: string, text: string, visible = true) {
  return {
    id: `line:${key}`,
    anchor: { kind: 'line', key },
    kind: 'text',
    text,
    visibility: visible ? 'visible' : 'collision',
    presentation: visible ? 'label' : 'none',
  };
}

/** The gap between a segment and a box, zero when the segment crosses the box. */
export function segmentBoxGap(a: Point, b: Point, box: Rect): number {
  if (!segmentClearsBox(a, b, box, 0)) return 0;
  const corners = [
    box,
    { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
  ];
  return Math.min(
    distanceToBox(a, box),
    distanceToBox(b, box),
    ...corners.map((corner) => segmentDistance(corner, a, b)),
  );
}

/** A 100 by 100 identity map with labelled, arrowed coordinate flows built from the rows. */
export function planarSpec(data: NonNullable<GeoMapSpec['lines']>['data']): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      projection: 'identity',
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'frame',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [0, 100],
                  [100, 100],
                  [100, 0],
                  [0, 0],
                ],
              ],
            },
          },
        ],
      },
    },
    data: [],
    encoding: {},
    lines: {
      data,
      key: nominal('id'),
      longitude: quantitative('x'),
      latitude: quantitative('y'),
      longitude2: quantitative('endX'),
      latitude2: quantitative('endY'),
      text: nominal('label'),
      curve: 'straight',
      arrow: true,
    },
  };
}
