import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../validate';

const square = (x: number) => [
  [x, 0],
  [x + 1, 0],
  [x + 1, 1],
  [x, 1],
  [x, 0],
];
const geometry = (index: number, props: Record<string, unknown>, id?: string) => ({
  type: 'Polygon',
  ...(id === undefined ? {} : { id }),
  properties: props,
  arcs: [[index]],
});
const topology = (geometries: unknown[]) => ({
  type: 'Topology',
  objects: { areas: { type: 'GeometryCollection', geometries } },
  arcs: [square(0), square(2), square(4)],
});
const idLess = (names: string[]) => topology(names.map((name, index) => geometry(index, { name })));

const mapWithCallout = (features: unknown, anchorId: string) => ({
  type: 'map',
  geo: { features, objectKey: 'areas', idField: 'name', projection: 'identity' },
  data: [{ name: 'North', v: 1 }],
  encoding: {
    key: { field: 'name', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
  },
  callouts: [{ id: 'c1', text: 'Note', anchor: { kind: 'feature', id: anchorId } }],
});
const errorPaths = (spec: unknown) => validateSpec(spec).errors.map((error) => error.path);

describe('map label ids on TopoJSON without geometry ids (#201)', () => {
  it('accepts a callout anchored by name through geo.idField', () => {
    const result = validateSpec(mapWithCallout(idLess(['North', 'South', 'East']), 'North'));
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
  });

  it('still rejects geometries whose derived ids collide', () => {
    expect(errorPaths(mapWithCallout(idLess(['North', 'North', 'East']), 'North'))).toContain(
      '/geo/features/1',
    );
  });

  it('prefers a geometry id over geo.idField, like the compiled map', () => {
    const features = topology([
      geometry(0, { name: 'North' }, 'n'),
      geometry(1, { name: 'North' }, 's'),
      geometry(2, { name: 'East' }),
    ]);
    expect(validateSpec(mapWithCallout(features, 'n')).errors).toEqual([]);
  });

  it('gives a geometry with neither an id nor the idField property no positional id', () => {
    const features = topology([
      geometry(0, { name: 'North' }),
      geometry(1, {}),
      geometry(2, { name: 'East' }),
    ]);
    expect(errorPaths(mapWithCallout(features, 'North'))).toContain('/geo/features/1');
  });
});
