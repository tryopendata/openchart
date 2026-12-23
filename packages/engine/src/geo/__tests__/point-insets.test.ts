import type { GeoInset, GeoMapSpec } from '@opendata-ai/openchart-core';
import atlas from 'us-atlas/states-10m.json';
import states from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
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
      ['TX', '100'],
      ['CA', '10'],
      ['PR', '80'],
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
        ['TX', '100'],
        ['HI', '70'],
        ['NY', '50'],
        ['CA', '10'],
      ],
    ]),
  );
});

describe('feature points drawn in an inset', () => {
  const options = { width: 800, height: 600 };
  const feature = { field: 'id', type: 'nominal' } as const;
  const key = { field: 'name', type: 'nominal' } as const;
  const rows = [
    { id: '06', name: 'CA', lon: -120, lat: 37 },
    { id: '48', name: 'TX', lon: -99, lat: 31 },
    { id: '15', name: 'HI', lon: -155.5, lat: 19.6 },
    { id: '72', name: 'PR' },
    { id: '66', name: 'GU' },
  ];

  function inset(id: string, label: string, featureId: string): GeoInset {
    return {
      id,
      label,
      featureIds: [featureId],
      placement: 'bottom-right',
      width: 120,
      projection: 'mercator',
    };
  }

  function stateMap(ids: string[], insets: GeoInset[]): GeoMapSpec {
    return {
      type: 'map',
      geo: {
        features: {
          ...atlas,
          objects: {
            states: {
              ...atlas.objects.states,
              geometries: atlas.objects.states.geometries.filter(({ id }) => ids.includes(id)),
            },
          },
        },
        projection: 'albersUsa',
        insets,
      },
      data: [],
      encoding: {},
      points: { data: rows.filter(({ id }) => ids.includes(id)), key, feature },
    };
  }

  it('includes inset-drawn feature points in the description, table, tooltips and focus match', () => {
    const hawaii = inset('hawaii', 'Hawaii', '15');
    const spec = stateMap(['06', '48', '15'], [hawaii]);
    const geo = { ...spec.geo, focus: { points: { field: 'name', value: 'HI' } } };
    const featureMap = { ...spec, geo };
    const coordinateMap = {
      ...spec,
      geo: { ...geo, insets: [{ ...hawaii, pointIds: ['HI'] }] },
      points: {
        data: rows.slice(0, 3),
        key,
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
      },
    };
    const describePoints = (map: unknown) => {
      const { a11y, focus, tooltipDescriptors, views, warnings } = compileGeoMap(map, options);
      return {
        a11y,
        focus,
        warnings,
        tooltipKeys: [...tooltipDescriptors.keys()].filter((id) => id.startsWith('point:')),
        viewKeys: views?.map(({ viewId, pointMarks }) => [
          viewId,
          pointMarks.map(({ key }) => key),
        ]),
      };
    };
    const expected = {
      a11y: {
        altText: 'Map showing 3 regions with 3 point markers',
        dataTableFallback: [
          ['CA', ''],
          ['TX', ''],
          ['HI', ''],
        ],
        keyboardNavigable: true,
        role: 'img',
      },
      focus: null,
      warnings: [],
      tooltipKeys: ['point:CA', 'point:TX', 'point:HI'],
      viewKeys: [
        ['root', ['CA', 'TX']],
        ['hawaii', ['HI']],
      ],
    };
    expect(describePoints(coordinateMap)).toEqual(expected);
    expect(describePoints(featureMap)).toEqual(expected);
  });

  it('reports only the feature points that no view draws', () => {
    const spec = stateMap(
      ['06', '48', '72', '66'],
      [{ ...inset('puerto-rico', 'Puerto Rico', '72'), removeFromMain: false }],
    );
    const { views, warnings } = compileGeoMap(spec, options);
    expect(
      views?.map(({ viewId, pointMarks }) => [viewId, pointMarks.map(({ key }) => key)]),
    ).toEqual([
      ['root', ['CA', 'TX']],
      ['puerto-rico', ['PR']],
    ]);
    expect(warnings.map(({ code, context }) => [code, context])).toEqual([
      ['NULL_PROJECTION', { features: ['Guam'] }],
      ['POINT_NULL_PROJECTION', { count: 1, samples: ['66'] }],
    ]);
  });

  it('rejects nonempty pointIds once per inset for feature placement', () => {
    const spec = stateMap(
      ['06', '48', '15', '72'],
      [
        { ...inset('hawaii', 'Hawaii', '15'), pointIds: ['HI'] },
        { ...inset('texas', 'Texas', '48'), pointIds: [] },
        { ...inset('puerto-rico', 'Puerto Rico', '72'), pointIds: ['PR', 'PR'] },
      ],
    );
    const errors: ValidationError[] = [];
    validateGeoMapSpec({ ...spec, points: { data: rows, feature } }, errors);
    expect(errors).toEqual(
      [0, 2].map((index) => ({
        path: `/geo/insets/${index}/pointIds`,
        code: 'INVALID_VALUE',
        message: 'Feature-placed points follow their region into an inset.',
        suggestion: "Remove pointIds or add the region to the inset's featureIds.",
      })),
    );
    expect(() => compileGeoMap(spec, options)).toThrow(/\/geo\/insets\/0\/pointIds/);
  });
});
