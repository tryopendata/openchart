import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import states from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import { renderStaticSVG } from '../static';

const data = ['06', '48', '36', '12', '17', '72'].map((id, index) => ({
  id,
  v: 2 + index * 9,
  category: ['a', 'b', 'c'][index % 3],
}));
const spec: GeoMapSpec = {
  type: 'map',
  geo: {
    features: states,
    projection: 'albersUsa',
    insets: [
      {
        id: 'pr',
        label: 'Puerto Rico',
        featureIds: ['72'],
        placement: 'bottom-right',
        width: 80,
        projection: 'mercator',
      },
    ],
  },
  data,
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
  },
  points: {
    data,
    feature: { field: 'id', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
    shape: { field: 'category', type: 'nominal' },
  },
};

it('draws Puerto Rico at 640×420 and fits both point keys on one row', () => {
  const options = { width: 640, height: 420 };
  const layout = compileGeoMap(spec, options);
  const color = layout.pointContinuousLegend;
  const shape = layout.pointCategoricalLegend;
  expect(shape?.entries.map(({ label, shape }) => [label, shape])).toEqual([
    ['a', 'circle'],
    ['b', 'square'],
    ['c', 'diamond'],
  ]);
  if (!color || !shape) throw new Error('Expected both point keys');
  expect(shape.bounds.y).toBe(color.bounds.y);
  expect(shape.bounds.x).toBeGreaterThan(color.bounds.x + color.bounds.width);
  expect(shape.bounds.x + shape.bounds.width).toBeLessThanOrEqual(options.width);

  const svg = new DOMParser().parseFromString(renderStaticSVG(spec, options), 'image/svg+xml');
  const paths = [...svg.querySelectorAll('path[data-feature-id="72"]')];
  expect(
    paths.map((path) => [
      path.closest('[data-geo-view-id]')?.getAttribute('data-geo-view-id'),
      path.getAttribute('d'),
    ]),
  ).toEqual([['pr', expect.stringMatching(/^M.+Z$/)]]);
});

it('drops a separate shape row before rejecting the inset at 640×420', () => {
  const options = { width: 640, height: 420 };
  const layout = compileGeoMap(
    {
      ...spec,
      points: {
        ...spec.points,
        data: data.map((row) => ({ ...row, category: row.category.repeat(40) })),
      },
    },
    options,
  );
  expect(layout.pointCategoricalLegend).toBeNull();
  expect(layout.pointContinuousLegend?.type).toBe('continuous');
  expect(layout.views?.find(({ viewId }) => viewId === 'pr')?.features.map(({ id }) => id)).toEqual(
    ['72'],
  );
});
