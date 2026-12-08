import type { GeoMapFeatureMark, GeoMapSpec } from '@opendata-ai/openchart-core';
import atlas from 'us-atlas/states-10m.json';
import { expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';

const stateIds = [
  '01',
  '02',
  '04',
  '05',
  '06',
  '08',
  '09',
  '10',
  '12',
  '13',
  '15',
  '16',
  '17',
  '18',
  '19',
  '20',
  '21',
  '22',
  '23',
  '24',
  '25',
  '26',
  '27',
  '28',
  '29',
  '30',
  '31',
  '32',
  '33',
  '34',
  '35',
  '36',
  '37',
  '38',
  '39',
  '40',
  '41',
  '42',
  '44',
  '45',
  '46',
  '47',
  '48',
  '49',
  '50',
  '51',
  '53',
  '54',
  '55',
  '56',
];
const mainIds = [...stateIds, '11'].sort();
const ids = [...mainIds, '72'];
const fillByGroup = { state: '#125d92', dc: '#9a342b', pr: '#177044' };
const spec: GeoMapSpec = {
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
  },
  data: ids.map((id) => ({ id, group: id === '72' ? 'pr' : id === '11' ? 'dc' : 'state' })),
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: {
      field: 'group',
      type: 'nominal',
      scale: { domain: Object.keys(fillByGroup), range: Object.values(fillByGroup) },
    },
  },
  legend: { show: false },
};

const OPTIONS = { width: 800, height: 600 };
const fills = (marks: GeoMapFeatureMark[]) =>
  marks.map(({ id, fill }) => [String(id), fill]).sort(([a], [b]) => a.localeCompare(b));
const mainFills = mainIds.map((id) => [id, id === '11' ? fillByGroup.dc : fillByGroup.state]);

it('colors fifty states and DC in the main view and Puerto Rico in a Mercator inset without dropped features', () => {
  const layout = compileGeoMap(
    {
      ...spec,
      geo: {
        ...spec.geo,
        insets: [
          {
            id: 'pr',
            label: 'Puerto Rico',
            featureIds: ['72'],
            placement: 'bottom-right',
            width: 120,
            projection: 'mercator',
          },
        ],
      },
    },
    OPTIONS,
  );

  expect(fills(layout.features)).toEqual(mainFills);
  expect(layout.views?.map(({ viewId, features }) => [viewId, fills(features)])).toEqual([
    ['root', mainFills],
    ['pr', [['72', fillByGroup.pr]]],
  ]);
  expect(layout.warnings.map(({ code }) => code)).toEqual([]);
});

it('warns that Puerto Rico was dropped when the same map has no inset', () => {
  const layout = compileGeoMap(spec, OPTIONS);
  expect(fills(layout.features)).toEqual(mainFills);
  expect(layout.warnings).toEqual([
    {
      code: 'NULL_PROJECTION',
      message: expect.stringContaining('Puerto Rico'),
      context: { features: ['Puerto Rico'] },
    },
  ]);
});
