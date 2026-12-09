import type { GeoMapSpec, ScaleConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../compiler/validate';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import {
  colorRegions,
  colorValidationSpec,
  expectedRampColor,
  MAP_OPTIONS,
  pointRegions,
  rampPlaybackSpec,
  rgbColor,
} from './fixtures/color-regions';

describe.each([12, 14])('gradient tick labels at %ipx', (small) => {
  it.each([
    330, 360, 680,
  ])('keeps the midpoint instead of its nearby round tick at %ipx', (width) => {
    const domainMid = 40.01;
    const spec = colorRegions({ type: 'linear', domainMid }, [0, domainMid, 100]);
    const color = spec.encoding.color;
    if (!color) throw new Error('Expected a feature color channel');
    color.format = '.2f';
    spec.theme = { fonts: { sizes: { small } } };
    const { continuousLegend: legend } = compileGeoMap(spec, { ...MAP_OPTIONS, width });
    if (!legend) throw new Error('Expected a gradient legend');
    const { bar, ticks } = legend;
    expect(
      ticks
        .filter(({ value }) => [0, 40, domainMid, 100].includes(value))
        .map(({ label, x }) => [label, (x - bar.x) / bar.width]),
    ).toEqual([
      ['0.00', 0],
      ['40.01', expect.closeTo(0.5, 8)],
      ['100.00', 1],
    ]);
  });
});

const CLASS_COLORS = ['#102040', '#478c79', '#ffc857', '#ff9922'];

it.each([
  { type: 'quantize', domainMid: 20, breaks: [-30, 20, 70], colors: [1, 1, 3] },
  { type: 'quantile', domainMid: 100, breaks: [4.5, 100, 150], colors: [0, 1, 2] },
] satisfies Array<{
  type: ScaleConfig['type'];
  domainMid: number;
  breaks: number[];
  colors: number[];
}>)('uses the $type midpoint classes for point fills and the key', (testCase) => {
  const spec = pointRegions();
  if (!spec.points?.color || !('field' in spec.points.color))
    throw new Error('Expected a point color channel');
  spec.points.color.scale = {
    type: testCase.type,
    range: CLASS_COLORS,
    domainMid: testCase.domainMid,
  };
  spec.colorKey = { distribution: true };
  const { pointMarks, pointContinuousLegend, colorKeys } = compileGeoMap(spec, MAP_OPTIONS);
  expect(pointContinuousLegend?.ticks.map(({ value }) => value)).toEqual(testCase.breaks);
  expect(pointMarks.map(({ key, fill }) => [key, rgbColor(fill)])).toEqual(
    ['Paris', 'Berlin', 'Warsaw'].map((key, index) => [
      key,
      rgbColor(CLASS_COLORS[testCase.colors[index]]),
    ]),
  );
  expect(
    colorKeys?.points?.classes.map(({ lower, upper, color, count }) => [
      lower,
      upper,
      rgbColor(color),
      count,
    ]),
  ).toEqual(
    CLASS_COLORS.map((color, index) => [
      testCase.breaks[index - 1],
      testCase.breaks[index],
      rgbColor(color),
      testCase.colors.filter((bin) => bin === index).length,
    ]),
  );
});

it('uses the inverse midpoint transform for all log distribution boundaries', () => {
  const spec = colorRegions({ type: 'log', domainMid: 10 }, [1, 10, 1000]);
  spec.colorKey = { distribution: true };
  const key = compileGeoMap(spec, MAP_OPTIONS).colorKeys?.features;
  const boundary = (index: number) =>
    index <= 12 ? 10 ** (index / 12) : 10 ** (1 + (index - 12) / 6);
  expect(key?.classes.map(({ lower, upper, count }) => [lower, upper, count])).toEqual(
    Array.from({ length: 24 }, (_, index) => [
      index === 0 ? undefined : expect.closeTo(boundary(index), 8),
      index === 23 ? undefined : expect.closeTo(boundary(index + 1), 8),
      [0, 12, 23].includes(index) ? 1 : 0,
    ]),
  );
});

it('paints interpolated playback values against the midpoint and all periods', () => {
  const spec: GeoMapSpec = {
    ...rampPlaybackSpec,
    encoding: {
      ...rampPlaybackSpec.encoding,
      color: {
        field: 'rate',
        type: 'quantitative',
        scale: {
          ...rampPlaybackSpec.encoding.color?.scale,
          type: 'linear',
          domainMid: 40,
        },
      },
    },
  };
  const playback = compileGeoMapPlayback(spec, MAP_OPTIONS);
  expect(
    Object.fromEntries(
      playback
        .fillsAt(0.5)
        .map(({ key, fill, binIndex, noData }) => [
          key,
          { fill: rgbColor(fill), binIndex, noData },
        ]),
    ),
  ).toEqual({
    FR: { fill: expectedRampColor(0.375), binIndex: undefined, noData: false },
    DE: { fill: expectedRampColor(0.3125), binIndex: undefined, noData: false },
    PL: { fill: expectedRampColor(0.75), binIndex: undefined, noData: false },
  });
});

it.each([
  { layer: 'features', path: '/encoding/color/scale/domainMid' },
  { layer: 'points', path: '/points/color/scale/domainMid' },
])('requires actual ramp colors when $layer supply an empty range', ({ layer, path }) => {
  const spec = colorValidationSpec(layer, { domainMid: 5, range: [] }, 2);
  expect(validateSpec(spec).errors.map(({ path, code }) => [path, code])).toEqual([
    [path, 'INVALID_VALUE'],
  ]);
});
