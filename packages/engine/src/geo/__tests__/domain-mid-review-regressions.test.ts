import { resolveTheme, type ScaleConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { MAP_PALETTE_NAMES } from '../../compiler/validation/helpers';
import { geoColorKeyPosition } from '../color-key';
import { resolveMapColorScale } from '../color-scale';
import { compileGeoMap } from '../compile-geo-map';
import {
  colorRegions,
  colorValidationSpec,
  MAP_OPTIONS,
  pointRegions,
  rgbColor,
} from './fixtures/color-regions';

const theme = resolveTheme({});
const scheme = 'redBlue';
const range = ['#f00', '#fff', '#00f'];

function classesFor(values: number[], scale: ScaleConfig) {
  const resolved = resolveMapColorScale(
    values,
    { field: 'rate', type: 'quantitative', scale },
    theme,
    'quantize',
  );
  if (resolved?.kind !== 'classed') throw new Error('Expected map color classes');
  return resolved.classes;
}

function pointSpec(scale: ScaleConfig, values: number[]) {
  const spec = pointRegions();
  if (!spec.points) throw new Error('Expected a point layer');
  spec.data = [];
  spec.encoding = {};
  spec.points.data = spec.points.data.map((row, index) => ({ ...row, volume: values[index] }));
  spec.points.color = { field: 'volume', type: 'quantitative', format: '.1f', scale };
  spec.colorKey = { activeValue: true };
  return spec;
}

it('interpolates the odd authored range consistently in feature fills, legend and key', () => {
  const spec = colorRegions({ range, domainMid: 50 }, [0, 30, 50]);
  spec.colorKey = { activeValue: true };
  const { features, continuousLegend, colorKeys } = compileGeoMap(spec, MAP_OPTIONS);
  const colors = ['rgb(255, 0, 0)', 'rgb(255, 170, 170)', 'rgb(170, 170, 255)', 'rgb(0, 0, 255)'];
  expect(features.map(({ id, fill }) => [id, rgbColor(fill)])).toEqual([
    ['FR', colors[0]],
    ['DE', colors[1]],
    ['PL', colors[2]],
  ]);
  expect(continuousLegend?.bins.map(({ color }) => rgbColor(color))).toEqual(colors);
  expect(
    colorKeys?.features?.classes.map(({ lower, upper, color }) => [lower, upper, rgbColor(color)]),
  ).toEqual([
    [undefined, 30, colors[0]],
    [30, 50, colors[1]],
    [50, 70, colors[2]],
    [70, undefined, colors[3]],
  ]);
});

it.each([5, 7])('spaces class colors evenly across %i authored stops', (stopCount) => {
  const colorAt = (green: number) => `rgb(255, ${green}, 0)`;
  const stops = Array.from({ length: stopCount }, (_, i) => colorAt(i * stopCount));
  const { colors } = classesFor([0, 100], { range: stops, domainMid: 50 });
  expect(colors).toEqual(
    Array.from({ length: stopCount + 1 }, (_, i) => colorAt(i * (stopCount - 1))),
  );
});

it.each([
  {
    name: 'a lone lower observation',
    values: [10, 60, 70, 80, 90],
    breaks: [30, 40, 50, 70, 80],
    bins: [0, 3, 4, 5, 5],
  },
  {
    name: 'a lone upper observation close to the midpoint',
    values: [10, 20, 30, 40, 51],
    breaks: [20, 30, 50, 50.2, 50.4],
    bins: [0, 1, 2, 2, 5],
  },
  {
    name: 'tied interior upper quantiles',
    values: [10, 20, 30, 40, 60, 70, 70, 70, 90],
    breaks: [20, 30, 50, 60, 70],
    bins: [0, 1, 2, 2, 4, 5, 5, 5, 5],
  },
])('uses round-step quantile breaks for $name', ({ values, breaks, bins }) => {
  const classes = classesFor(values, { type: 'quantile', scheme, domainMid: 50 });
  expect({ breaks: classes.breaks, bins: values.map(classes.binIndex) }).toEqual({ breaks, bins });
});

it.each([
  { midpoint: 1e20, breaks: [0, 5e19, 1e20, 1.5e20, 2e20] },
  { midpoint: 0.002, breaks: [0.001, 0.0015, 0.002, 0.0025, 0.003] },
  { midpoint: 1.77e308, breaks: [1.27e308, 1.77e308, Number.MAX_VALUE] },
  { midpoint: Number.MAX_VALUE, breaks: [Number.MAX_VALUE] },
])('keeps magnitude-sized distinct boundaries around a constant $midpoint', ({
  midpoint,
  breaks,
}) => {
  const classes = classesFor([midpoint], { scheme, domainMid: midpoint });
  expect({
    breaks: classes.breaks,
    bins: breaks.map(classes.binIndex),
  }).toEqual({ breaks, bins: breaks.map((_, index) => index + 1) });
});

it('tidies computed key bounds while keeping the authored midpoint exact', () => {
  const domainMid = 5.400000000000001;
  const spec = colorRegions({ domainMid, range: undefined, scheme }, [3, domainMid, 9]);
  spec.colorKey = { activeValue: true };
  const { colorKeys } = compileGeoMap(spec, MAP_OPTIONS);
  expect(colorKeys?.features?.classes.map(({ lower, upper }) => [lower, upper])).toEqual([
    [undefined, 3.4],
    [3.4, 4.4],
    [4.4, domainMid],
    [domainMid, 6.4],
    [6.4, 7.4],
    [7.4, undefined],
  ]);
});

describe.each(['features', 'points'])('midpoint validation for %s', (layer) => {
  const channel = layer === 'features' ? 'encoding.color' : 'points.color';
  const path = `/${channel.replace('.', '/')}/scale`;
  function errorsFor(scale: Record<string, unknown>) {
    const errors: ValidationError[] = [];
    validateGeoMapSpec(colorValidationSpec(layer, scale, 2), errors);
    return errors;
  }

  it.each([
    { name: 'below domainMin', domainMin: 51 },
    { name: 'at domainMin', domainMin: 50 },
    { name: 'above domainMax', domainMax: 49 },
    { name: 'at domainMax', domainMax: 50 },
  ])('rejects a continuous midpoint $name and accepts the same classed bounds', ({
    domainMin,
    domainMax,
  }) => {
    const scale = { scheme, domainMid: 50, domainMin, domainMax };
    expect([
      errorsFor({ ...scale, type: 'linear' }),
      errorsFor({ ...scale, type: 'quantile' }),
    ]).toEqual([
      [
        {
          path: `${path}/domainMid`,
          code: 'INVALID_VALUE',
          message: 'domainMid must lie strictly inside the authored domain.',
          suggestion: 'Correct or omit domainMid.',
        },
      ],
      [],
    ]);
  });

  it.each([
    'redBleu',
    'constructor',
  ])('reports the unknown palette %s once with suggestions', (name) => {
    expect(errorsFor({ scheme: name, domainMid: 50 })).toEqual([
      {
        path: `${path}/scheme`,
        code: 'INVALID_VALUE',
        message: `Spec error: ${channel}.scale.scheme "${name}" is not a supported map palette`,
        suggestion: `Maps support sequential and diverging palettes: ${MAP_PALETTE_NAMES}. The default is the theme's default sequential ramp ("blue" unless colors.defaultSequential is set).`,
      },
    ]);
  });

  it.each([
    {
      name: 'a reversed domain',
      bounds: { domain: [100, 0] },
      message: 'Domain [100, 0] must be in ascending order for',
    },
    {
      name: 'reversed one-sided bounds',
      bounds: { domainMin: 100, domainMax: 0 },
      message: 'domainMin (100) must be below domainMax (0) for',
    },
  ])('reports $name once as out of order', ({ bounds, message }) => {
    expect(errorsFor({ type: 'linear', domainMid: 50, ...bounds })).toEqual([
      {
        path,
        code: 'INVALID_VALUE',
        message: `${message} "${channel === 'points.color' ? 'volume' : 'rate'}".`,
        suggestion: 'Put the lower bound first.',
      },
    ]);
  });
});

it.each([
  { name: 'with a midpoint', domainMid: 50 },
  { name: 'without a midpoint', domainMid: undefined },
])('matches the explicit quantile key and active marker for default point classing $name', ({
  domainMid,
}) => {
  const scale = { scheme, domainMid, domain: [0, 100] };
  const compileKey = (config: ScaleConfig) => {
    const key = compileGeoMap(pointSpec(config, [0, 50, 150]), MAP_OPTIONS).colorKeys?.points;
    if (!key) throw new Error('Expected a point color key');
    return key;
  };
  const key = compileKey(scale);
  expect(key).toEqual(compileKey({ ...scale, type: 'quantile' }));
  const outer = key.classes.at(-1);
  if (!outer) throw new Error('Expected an outer point color class');
  expect([
    key.clampDomain,
    key.activeLabels?.['number:150'],
    geoColorKeyPosition(key, 150),
  ]).toEqual([
    undefined,
    ['A: 150.0'],
    { x: outer.x + outer.width / 2, outside: false, missing: false },
  ]);
});

it('reverses named schemes and preserves authored color order when classing around a midpoint', () => {
  const lowest = (scale: ScaleConfig) => rgbColor(classesFor([0, 100], scale).color(0));
  const domains = [undefined, 50].map((domainMid) => ({ domainMid, reverse: true }));
  expect(
    domains.map((scale) => [lowest({ ...scale, range }), lowest({ ...scale, scheme })]),
  ).toEqual(
    domains.map(() => ['rgb(255, 0, 0)', rgbColor(theme.colors.diverging.redBlue.at(-1) ?? '')]),
  );
});

it.each([
  'features',
  'points',
])('describes the formatted center of a continuous ramp for %s', (layer) => {
  const scale: ScaleConfig = { type: 'linear', range, domain: [-10, 20] };
  const compileText = (domainMid?: number) => {
    const values = [-10, 0, 20];
    const config = { ...scale, domainMid };
    const spec = layer === 'points' ? pointSpec(config, values) : colorRegions(config, values);
    if (spec.encoding.color) spec.encoding.color.format = '.1f';
    return compileGeoMap(spec, MAP_OPTIONS).a11y.altText;
  };
  const prefix =
    layer === 'features'
      ? 'Map showing 3 regions with quantitative data. '
      : 'Map showing 3 regions with 3 point markers ';
  const suffix = layer === 'features' ? '.' : ' for points.';
  expect([compileText(0), compileText()]).toEqual([
    `${prefix}Color ramp from −10.0 to 20.0, centered on 0.0${suffix}`,
    `${prefix}Color ramp from −10.0 to 20.0${suffix}`,
  ]);
});
