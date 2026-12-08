import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import states from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';

const rows = [
  { id: 'CA', lon: -120, lat: 37, value: 10 },
  { id: 'TX', lon: -99, lat: 31, value: 100 },
  { id: 'NY', lon: -75, lat: 43, value: 50 },
  { id: 'HI', lon: -155.5, lat: 19.6, value: 70 },
  { id: 'PR', lon: -66.5, lat: 18.2, value: 80 },
];

function pointInset(id: 'HI' | 'PR', include: string[], removeFromMain: boolean): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: states,
      projection: 'albersUsa',
      insets: [
        {
          id: 'detail',
          label: id === 'HI' ? 'Hawaii' : 'Puerto Rico',
          featureIds: [id === 'HI' ? '15' : '72'],
          placement: 'bottom-right',
          width: 120,
          projection: 'mercator',
          pointIds: [id],
          removeFromMain,
        },
      ],
    },
    data: [],
    encoding: {},
    points: {
      data: rows.filter((row) => include.includes(row.id)),
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
      key: { field: 'id', type: 'nominal' },
      size: { field: 'value', type: 'quantitative' },
    },
  };
}

const options = { width: 800, height: 600 };

it('counts and lists a point drawn only in an inset without warning that it was dropped', () => {
  const layout = compileGeoMap(pointInset('PR', ['CA', 'TX', 'PR'], true), options);
  expect({
    points: layout.views?.map((view) => view.pointMarks.map(({ key }) => key)),
    count: layout.a11y.altText.match(/\d+ point markers/)?.[0],
    rows: layout.a11y.dataTableFallback,
    dropped: layout.warnings.filter(({ code }) => code === 'POINT_NULL_PROJECTION'),
  }).toEqual({
    points: [['TX', 'CA'], ['PR']],
    count: '3 point markers',
    rows: [
      ['TX', ''],
      ['CA', ''],
      ['PR', ''],
    ],
    dropped: [],
  });
});

it('keeps the phase 5 area order when points move to an inset or are drawn twice', () => {
  const readingOrder = [true, false].map((removeFromMain) => {
    const { a11y } = compileGeoMap(
      pointInset('HI', ['CA', 'TX', 'NY', 'HI'], removeFromMain),
      options,
    );
    return [a11y.altText.match(/\d+ point markers/)?.[0], a11y.dataTableFallback];
  });
  expect(readingOrder).toEqual(
    [true, false].map(() => [
      '4 point markers',
      [
        ['TX', ''],
        ['HI', ''],
        ['NY', ''],
        ['CA', ''],
      ],
    ]),
  );
});
