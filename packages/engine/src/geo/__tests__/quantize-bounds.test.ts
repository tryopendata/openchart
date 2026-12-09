import { resolveTheme, type ScaleConfig } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { resolveMapColorScale } from '../color-scale';
import { compileGeoMap } from '../compile-geo-map';
import { colorRegions, MAP_OPTIONS, pointRegions, RAMP_COLORS } from './fixtures/color-regions';

const [low, mid, high] = RAMP_COLORS;
// Three colors over the bounded [0, 100] domain: breaks at 100/3 and 200/3.
const [lowBreak, highBreak] = [33.3333333333, 66.6666666667];

function classBreaks(scale: ScaleConfig, values = [0, 30, 50]) {
  const channel = {
    field: 'rate',
    type: 'quantitative' as const,
    scale: { range: RAMP_COLORS, ...scale },
  };
  const resolved = resolveMapColorScale(values, channel, resolveTheme(), 'quantize');
  if (resolved?.kind !== 'classed') throw new Error('Expected a classed map color scale');
  return resolved.classes.breaks;
}

it('uses either finite quantize bound and preserves an authored domain', () => {
  const bounds = { domainMin: -50, domainMax: 100 };
  expect({
    lower: classBreaks({ domainMin: bounds.domainMin }),
    upper: classBreaks({ domainMax: bounds.domainMax }),
    both: classBreaks(bounds),
    upperWithInvalidLower: classBreaks({ domainMin: -Infinity, domainMax: bounds.domainMax }),
    lowerWithInvalidUpper: classBreaks({ domainMin: bounds.domainMin, domainMax: NaN }),
    authored: classBreaks({ ...bounds, domain: [0, 75] }),
    partial: classBreaks({ ...bounds, domain: [10] }),
    tidy: classBreaks({ domainMax: 0.09 }, [0, 0.01, 0.03]),
  }).toEqual({
    // Three authored colors give three classes. Where the nice ladder lands on
    // two, the breaks are min + (i + 1) * (max - min) / 3.
    lower: [-16.6666666667, 16.6666666667],
    upper: [33.3333333333, 66.6666666667],
    both: [0, 50],
    upperWithInvalidLower: [33.3333333333, 66.6666666667],
    lowerWithInvalidUpper: [-16.6666666667, 16.6666666667],
    authored: [25, 50],
    partial: [20, 40],
    tidy: [0.03, 0.06],
  });
});

it('uses quantize bounds on the same sides as their midpoint classes', () => {
  const centered = { type: 'quantize', domainMid: 20 } as const;
  expect({
    lower: classBreaks({ ...centered, domainMin: -60 }),
    upper: classBreaks({ ...centered, domainMax: 100 }),
    both: classBreaks({ ...centered, domainMin: -200, domainMax: 100 }),
    lowerOnUpperSide: classBreaks({ ...centered, domainMin: 25, domainMax: 30 }, [-60, 0, 30]),
    upperOnLowerSide: classBreaks({ ...centered, domainMin: 0, domainMax: 10 }, [0, 30, 100]),
    reversed: classBreaks({ ...centered, domainMin: 30, domainMax: 10 }),
  }).toEqual({
    lower: [-30, 20, 70],
    upper: [-30, 20, 70],
    both: [-80, 20, 120],
    lowerOnUpperSide: [-30, 20, 70],
    upperOnLowerSide: [-30, 20, 70],
    reversed: [0, 20, 40],
  });
});

it('uses valid bounds for quantize while quantile and threshold keep their original breaks', () => {
  const bounds = { domainMin: -50, domainMax: 100 };
  expect({
    quantize: classBreaks({ ...bounds, type: 'quantize' }),
    quantile: classBreaks({ ...bounds, type: 'quantile', domainMax: 35 }),
    centeredQuantile: classBreaks(
      { ...bounds, type: 'quantile', domainMid: 20 },
      [0, 0, 10, 21, 50],
    ),
    threshold: classBreaks({ ...bounds, type: 'threshold', domain: [10, 45] }),
  }).toEqual({
    quantize: [0, 50],
    quantile: [20, expect.closeTo(36 + 2 / 3)],
    centeredQuantile: [0, 20, 35.5],
    threshold: [10, 45],
  });
});

function boundedMap() {
  const spec = colorRegions({ domainMax: 100 }, [0, 30, 50]);
  const points = pointRegions('quantize').points;
  if (!points?.color || !('field' in points.color))
    throw new Error('Expected a point color channel');
  return {
    ...spec,
    colorKey: { distribution: true, activeValue: true },
    points: {
      ...points,
      data: points.data.map((row, index) => ({ ...row, volume: [0, 30, 50][index] })),
      color: { ...points.color, scale: { ...points.color.scale, domainMax: 100 } },
    },
  };
}

it('uses bounded quantize classes for feature and point paint, legends and color keys', () => {
  const layout = compileGeoMap(boundedMap(), MAP_OPTIONS);
  const legend = (key: typeof layout.continuousLegend) => ({
    ticks: key?.ticks.map(({ value, label }) => [value, label]),
    colors: key?.bins.map(({ color }) => color),
  });
  const classes = (key: NonNullable<typeof layout.colorKeys>['features']) =>
    key?.classes.map(({ lower, upper, color, count }) => [lower, upper, color, count]);
  const expectedLegend = {
    ticks: [
      [lowBreak, '33.33'],
      [highBreak, '66.67'],
    ],
    colors: [low, mid, high],
  };
  const expectedClasses = [
    [undefined, lowBreak, low, 2],
    [lowBreak, highBreak, mid, 1],
    [highBreak, undefined, high, 0],
  ];
  expect({
    features: layout.features.map(({ id, fill, binIndex }) => [id, fill, binIndex]),
    points: layout.pointMarks.map(({ key, fill }) => [key, fill]),
    legends: [legend(layout.continuousLegend), legend(layout.pointContinuousLegend)],
    keys: [classes(layout.colorKeys?.features), classes(layout.colorKeys?.points)],
  }).toEqual({
    features: [
      ['FR', low, 0],
      ['DE', low, 0],
      ['PL', mid, 1],
    ],
    points: [
      ['Paris', low],
      ['Berlin', low],
      ['Warsaw', mid],
    ],
    legends: [expectedLegend, expectedLegend],
    keys: [expectedClasses, expectedClasses],
  });
});

it('freezes bounded feature and point classes during playback and static sampling', () => {
  const spec = boundedMap();
  const time = { field: 'year', type: 'quantitative' } as const;
  const values = [
    [0, 20, 40],
    [0, 50, 50],
  ];
  const playbackSpec = {
    ...spec,
    data: values.flatMap((rates, period) =>
      spec.data.map((row, index) => ({ ...row, rate: rates[index], year: 2020 + period })),
    ),
    encoding: { ...spec.encoding, time },
    points: {
      ...spec.points,
      data: values.flatMap((volumes, period) =>
        spec.points.data.map((row, index) => ({
          ...row,
          volume: volumes[index],
          year: 2020 + period,
        })),
      ),
      time,
    },
  };
  const playback = compileGeoMapPlayback(playbackSpec, MAP_OPTIONS);
  const staticFrame = compileGeoMap(playbackSpec, { ...MAP_OPTIONS, playbackT: 0 });
  const breaks = ({ continuousLegend, pointContinuousLegend }: typeof playback.base) =>
    [continuousLegend, pointContinuousLegend].map((legend) =>
      legend?.ticks.map(({ value }) => value),
    );
  expect({
    breaks: [breaks(playback.base), breaks(staticFrame)],
    playback: [0, 0.5, 1].map((t) => ({
      regions: Object.fromEntries(playback.fillsAt(t).map(({ key, fill }) => [key, fill])),
      points: Object.fromEntries(playback.pointsAt(t).map(({ key, fill }) => [key, fill])),
    })),
    staticFills: [staticFrame.features, staticFrame.pointMarks].map((marks) =>
      marks.map(({ fill }) => fill),
    ),
  }).toEqual({
    breaks: [
      [
        [lowBreak, highBreak],
        [lowBreak, highBreak],
      ],
      [
        [lowBreak, highBreak],
        [lowBreak, highBreak],
      ],
    ],
    // Values at t = 0, 0.5, 1 are [0, 20, 40], [0, 35, 45] and [0, 50, 50].
    playback: [
      { regions: { FR: low, DE: low, PL: mid }, points: { Paris: low, Berlin: low, Warsaw: mid } },
      { regions: { FR: low, DE: mid, PL: mid }, points: { Paris: low, Berlin: mid, Warsaw: mid } },
      { regions: { FR: low, DE: mid, PL: mid }, points: { Paris: low, Berlin: mid, Warsaw: mid } },
    ],
    staticFills: [
      [low, low, mid],
      [low, low, mid],
    ],
  });
});

it.each([
  [
    'out-of-order bounds',
    { domainMin: 30, domainMax: 30 },
    'SCALE_BOUND_IGNORED',
    /domainMin.*domainMax/,
  ],
  [
    'lower bound at the midpoint',
    { domainMin: 20, domainMid: 20 },
    'SCALE_BOUND_IGNORED',
    /domainMin.*domainMid/,
  ],
  [
    'upper bound below the midpoint',
    { domainMax: 10, domainMid: 20 },
    'SCALE_BOUND_IGNORED',
    /domainMax.*domainMid/,
  ],
  [
    'lower bound above the data',
    { domainMin: 101 },
    'SCALE_DOMAIN_EXCLUDES_DATA',
    /domainMin.*maximum/,
  ],
  [
    'upper bound below the data',
    { domainMax: -1 },
    'SCALE_DOMAIN_EXCLUDES_DATA',
    /domainMax.*minimum/,
  ],
] satisfies [
  string,
  ScaleConfig,
  string,
  RegExp,
][])('warns for %s on explicit and default quantize', (_label, bounds, code, message) => {
  const input = boundedMap();
  const warnings = ([undefined, 'quantize'] as const).map((type) =>
    compileGeoMap(
      {
        ...input,
        encoding: {
          ...input.encoding,
          color: {
            field: 'rate',
            type: 'quantitative',
            scale: { range: RAMP_COLORS, ...bounds, type },
          },
        },
        points: {
          ...input.points,
          color: {
            field: 'volume',
            type: 'quantitative',
            scale: { range: RAMP_COLORS, ...bounds, type: 'quantize' },
          },
        },
      },
      MAP_OPTIONS,
    ).warnings.map(({ code, message }) => ({ code, message })),
  );
  expect(warnings).toEqual(
    [undefined, 'quantize'].map(() => [
      { code, message: expect.stringMatching(message) },
      { code, message: expect.stringMatching(message) },
    ]),
  );
});
