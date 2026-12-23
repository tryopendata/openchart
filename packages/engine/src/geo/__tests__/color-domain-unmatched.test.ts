import type { GeoMapLayout } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import { compileGeoMapFrame } from '../compile-geo-map';
import { keysNamingFeatures } from '../join';

const OPTIONS = { width: 600, height: 400 };
const IDS = [1, 2, 3, 4, 5, 6, 7, 8];
const square = (i: number) => ({
  type: 'Feature' as const,
  id: `R${i}`,
  properties: { name: `R${i}` },
  geometry: {
    type: 'Polygon' as const,
    coordinates: [
      [
        [i * 2, 0],
        [i * 2 + 1, 0],
        [i * 2 + 1, 1],
        [i * 2, 1],
        [i * 2, 0],
      ],
    ],
  },
});
const features = { type: 'FeatureCollection' as const, features: IDS.map(square) };
const matched = IDS.map((i) => ({ key: `R${i}`, value: i * 10 }));
const unmatched = [
  { key: 'X1', value: 1000 },
  { key: 'X2', value: 2000 },
  { key: 'X3', value: 3000 },
];
const diverging = ['#b2182b', '#ef8a62', '#fddbc7', '#d1e5f0', '#67a9cf', '#2166ac'];

const mapSpec = (data: Array<Record<string, unknown>>, scale: Record<string, unknown>) => ({
  type: 'map',
  geo: { features, projection: 'mercator' },
  data,
  encoding: {
    key: { field: 'key', type: 'nominal' },
    color: { field: 'value', type: 'quantitative', scale },
  },
});

const colorOutput = (layout: GeoMapLayout) => ({
  fills: layout.features.map((f) => f.fill),
  legend: layout.continuousLegend,
});

describe('map color domain ignores rows that join no region (#206)', () => {
  it.each([
    ['quantile', { type: 'quantile' }],
    ['quantile with domainMid', { type: 'quantile', domainMid: 45, range: diverging }],
    ['quantize', { type: 'quantize' }],
    ['linear', {}],
  ])('%s: unmatched rows leave fills and legend unchanged', (_name, scale) => {
    const without = compileGeoMap(mapSpec(matched, scale), OPTIONS);
    const withUnmatched = compileGeoMap(mapSpec([...matched, ...unmatched], scale), OPTIONS);
    expect(new Set(without.features.map((f) => f.fill)).size).toBeGreaterThan(1);
    expect(colorOutput(withUnmatched)).toEqual(colorOutput(without));
  });

  it('excludes duplicate-key rows, which draw with the neutral fill', () => {
    const scale = { type: 'quantize' };
    const without = compileGeoMap(mapSpec(matched, scale), OPTIONS);
    const withDuplicate = compileGeoMap(
      mapSpec([...matched, { key: 'X1', value: 5000 }, { key: 'X1', value: 6000 }], scale),
      OPTIONS,
    );
    expect(colorOutput(withDuplicate)).toEqual(colorOutput(without));
  });

  it('playback: an outlier row for an unknown key does not move the frame breaks', () => {
    const scale = { type: 'quantize' };
    const secondPeriod = matched.map((row) => ({ ...row, value: row.value + 5 }));
    const periodRows = [...matched, ...secondPeriod];
    const frame = (colorRows: Array<Record<string, unknown>>) =>
      compileGeoMapFrame(mapSpec(matched, scale), OPTIONS, { colorRows });
    const baseline = frame(periodRows);
    const withOutlier = frame([...periodRows, { key: 'X1', value: 10_000 }]);
    expect(colorOutput(withOutlier)).toEqual(colorOutput(baseline));
    // Keys repeated across periods still count: the domain reaches the second period's max.
    expect(colorOutput(baseline)).not.toEqual(colorOutput(frame(matched)));
  });
});

describe('keysNamingFeatures', () => {
  const featureObjs = [
    { id: 'R1', properties: { name: 'Alpha' } },
    { id: 'R2', properties: { name: 'Beta' } },
  ];

  it('counts keys repeated per period once and keeps case-insensitive matches', () => {
    expect(keysNamingFeatures(featureObjs, ['R1', 'R1', 'r2', 'r2', 'X1'], 'id')).toEqual(
      new Set(['R1', 'r2']),
    );
  });

  it('drops keys whose case variants collide, like the join does', () => {
    // 'gamma' and 'GAMMA' both fold onto feature Gamma, so neither names it.
    const named = keysNamingFeatures(
      [...featureObjs, { id: 'Gamma', properties: {} }],
      ['gamma', 'GAMMA', 'r1'],
      'id',
    );
    expect(named).toEqual(new Set(['r1']));
  });

  it('reads the id from properties when an idField is set', () => {
    expect(keysNamingFeatures(featureObjs, ['beta', 'R1'], 'name')).toEqual(new Set(['beta']));
  });
});
