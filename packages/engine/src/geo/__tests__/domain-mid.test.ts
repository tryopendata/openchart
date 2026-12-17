import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { type EncodingChannel, resolveTheme, type ScaleConfig } from '@opendata-ai/openchart-core';
import { tickStep } from 'd3-array';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateSpec } from '../../compiler/validate';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { MAP_PALETTE_NAMES } from '../../compiler/validation/helpers';
import { resolveRampColors, sampleRampColors } from '../../legend/continuous';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { geoColorKeyPosition } from '../color-key';
import { resolveMapColorScale } from '../color-scale';
import {
  colorRegions,
  colorValidationSpec,
  expectedRampColor,
  logMarkerKey,
  MAP_OPTIONS,
  pointRegions,
  RAMP_COLORS,
  rampPlaybackSpec,
  rgbColor,
  sampleGradient,
} from './fixtures/color-regions';

const theme = resolveTheme({});
const scheme = 'redBlue';
const color: EncodingChannel = { field: 'rate', type: 'quantitative' };
const schemeColors = resolveRampColors({ ...color, scale: { scheme } }, theme);

function rampFor(values: number[], scale: ScaleConfig) {
  const result = resolveMapColorScale(values, { ...color, scale }, theme, 'quantize');
  if (result?.kind !== 'continuous') throw new Error('Expected a continuous map color scale');
  return result.ramp;
}

function classesFor(values: number[], scale: ScaleConfig) {
  const result = resolveMapColorScale(values, { ...color, scale }, theme, 'quantize');
  if (result?.kind !== 'classed') throw new Error('Expected a classed map color scale');
  return result.classes;
}

describe('continuous map scales with domainMid', () => {
  it('puts the neutral vote-share color at 50', () => {
    const ramp = rampFor([0, 100], { type: 'linear', scheme, domainMid: 50 });
    expect([0, 50, 100].map((value) => ramp.position(value))).toEqual([0, 0.5, 1]);
    expect([0, 50, 100].map((value) => rgbColor(ramp.color(value)))).toEqual(
      [schemeColors[0], schemeColors[3], schemeColors[6]].map(rgbColor),
    );
  });

  it('assigns half of the ramp to each side of 5.4 over 3 to 9', () => {
    const ramp = rampFor([3, 9], { type: 'linear', range: RAMP_COLORS, domainMid: 5.4 });
    const probes = [3, 4.2, 5.4, 7.2, 9];
    const positions = [0, 0.25, 0.5, 0.75, 1];
    expect(probes.map((value) => ramp.position(value))).toEqual(
      positions.map((position) => expect.closeTo(position, 8)),
    );
    expect(probes.map((value) => rgbColor(ramp.color(value)))).toEqual(
      positions.map(expectedRampColor),
    );
  });

  it.each([
    { side: 'above', values: [60, 70, 90], domain: [50, 90], positions: [0.625, 0.75, 1] },
    { side: 'below', values: [10, 30, 40], domain: [10, 50], positions: [0, 0.25, 0.375] },
  ])('widens the domain to 50 when all values are $side it', ({ values, domain, positions }) => {
    const ramp = rampFor(values, { type: 'linear', range: RAMP_COLORS, domainMid: 50 });
    expect(ramp.domain).toEqual(domain);
    expect(ramp.position(50)).toBe(0.5);
    expect(values.map((value) => ramp.position(value))).toEqual(positions);
    expect(values.map((value) => rgbColor(ramp.color(value)))).toEqual(
      positions.map(expectedRampColor),
    );
  });

  it('includes the authored midpoint once among the ascending ramp ticks', () => {
    const { ticks } = rampFor([3, 9], { type: 'linear', scheme, domainMid: 5.4 });
    expect([ticks[0], ...ticks.filter((tick) => tick === 5.4), ticks.at(-1)]).toEqual([3, 5.4, 9]);
    expect(ticks).toEqual([...new Set(ticks)].sort((a, b) => a - b));
  });

  it.each([
    { high: 100, upperProbe: Math.sqrt(1000) },
    { high: 1000, upperProbe: 100 },
  ])('centers the log ramp from 1 to $high on 10 in log space', ({ high, upperProbe }) => {
    const ramp = rampFor([1, high], { type: 'log', range: RAMP_COLORS, domainMid: 10 });
    const probes = [1, Math.sqrt(10), 10, upperProbe, high];
    const positions = [0, 0.25, 0.5, 0.75, 1];
    expect(probes.map((value) => ramp.position(value))).toEqual(
      positions.map((position) => expect.closeTo(position, 8)),
    );
    expect(rgbColor(ramp.color(10))).toBe(expectedRampColor(0.5));
  });
});

it('falls back before interpolating unbound colors in midpoint classes', () => {
  const spec = colorRegions(
    { domainMid: 0, range: ['var(--low)', '#dddddd', 'var(--high)'] },
    [-10, 0, 10],
  );
  const paths: string[] = [];
  const actual = compileGeoMap(spec, {
    ...MAP_OPTIONS,
    onDiagnostic(issue) {
      if (issue.code === 'paint.unresolved') paths.push(issue.path!);
    },
  });
  const control = compileGeoMap(
    colorRegions({ domainMid: 0, scheme: 'redBlue', range: undefined }, [-10, 0, 10]),
    MAP_OPTIONS,
  );
  expect(paths).toEqual(['/encoding/color/scale/range/0', '/encoding/color/scale/range/2']);
  expect(actual.features.map(({ id, fill, binIndex }) => [id, fill, binIndex])).toEqual([
    ['FR', '#d6604d', 1],
    ['DE', '#92c5de', 3],
    ['PL', '#2166ac', 5],
  ]);
  expect(actual.features.map((f) => f.fill)).toEqual(control.features.map((f) => f.fill));
  expect(actual.continuousLegend?.bins.map((bin) => bin.color)).toEqual([
    '#b2182b',
    '#d6604d',
    '#f4a582',
    '#92c5de',
    '#4393c3',
    '#2166ac',
  ]);
  expect(actual.continuousLegend?.ticks.map((tick) => tick.value)).toEqual([-10, -5, 0, 5, 10]);
  expect(actual.continuousLegend).toEqual(control.continuousLegend);
});

describe('classed map scales with domainMid', () => {
  it.each([
    { name: 'vote share', values: [0, 100], mid: 50 },
    { name: 'rate', values: [3, 9], mid: 5.4 },
  ])('gives the $name scale three evenly spaced classes on each side', ({ values, mid }) => {
    const { breaks, colors, binIndex } = classesFor(values, { scheme, domainMid: mid });
    const step = mid - breaks[1];
    expect(step).toBeGreaterThan(0);
    expect(step).toBeCloseTo(tickStep(0, step, 1), 8);
    expect(breaks).toEqual([
      expect.closeTo(mid - 2 * step, 8),
      expect.closeTo(mid - step, 8),
      mid,
      expect.closeTo(mid + step, 8),
      expect.closeTo(mid + 2 * step, 8),
    ]);
    expect(colors.map(rgbColor)).toEqual(sampleRampColors(schemeColors, 6).map(rgbColor));
    expect([mid - 0.01, mid, mid + 0.01].map(binIndex)).toEqual([2, 3, 3]);
  });

  it('takes quantiles separately on each side of the midpoint', () => {
    const range = [schemeColors[0], schemeColors[2], schemeColors[4], schemeColors[6]];
    const { breaks, colors, binIndex } = classesFor([1, 2, 7, 9, 20, 30, 40, 60, 90], {
      type: 'quantile',
      range,
      domainMid: 10,
    });
    expect(breaks).toEqual([4.5, 10, 40]);
    expect(colors.map(rgbColor)).toEqual(range.map(rgbColor));
    expect([1, 4.5, 9, 10, 30, 40, 90].map(binIndex)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });

  it('keeps the legacy neutral class around zero when the midpoint is omitted', () => {
    const { breaks, colors, color: fill } = classesFor([-10, 0, 10], { scheme });
    expect(breaks).toEqual([-7.5, -2.5, 2.5, 7.5]);
    expect(colors.map(rgbColor)).toEqual(
      [0, 2, 3, 5, 6].map((index) => rgbColor(schemeColors[index])),
    );
    expect([-1, 0, 1].map((value) => rgbColor(fill(value)))).toEqual(
      [-1, 0, 1].map(() => rgbColor(schemeColors[3])),
    );
  });

  it('starts the upper class at an explicit zero midpoint', () => {
    const { breaks, binIndex } = classesFor([-10, 0, 10], { scheme, domainMid: 0 });
    expect(breaks.slice(0, 2)).toEqual(
      breaks
        .slice(3)
        .reverse()
        .map((value) => -value),
    );
    expect(breaks[2]).toBe(0);
    expect([-0.01, 0, 0.01].map(binIndex)).toEqual([2, 3, 3]);
  });
});

const vote = { name: 'vote-share features', domain: [0, 100], mid: 50, mirrored: [25, 75] };
const rate = { name: 'rate features', domain: [3, 9], mid: 5.4, mirrored: [4.2, 7.2] };
const mapCases = [
  { ...vote, layer: 'features', format: '.0f' },
  { ...rate, layer: 'features', format: '.1f' },
  { ...rate, layer: 'points', format: '.1f', name: 'rate points' },
];

function compileColors(layer: string, format: string, scale: ScaleConfig, values: number[]) {
  const isPoints = layer === 'points';
  const base = isPoints ? pointRegions() : colorRegions(scale, values);
  const spec = { ...base, colorKey: { activeValue: true } };
  if (isPoints && spec.points) {
    spec.data = [];
    spec.encoding = {};
    spec.points = {
      ...spec.points,
      data: spec.points.data.map((row, index) => ({ ...row, volume: values[index] })),
      color: { field: 'volume', type: 'quantitative', format, scale },
    };
  } else {
    spec.encoding = { ...spec.encoding, color: { ...color, format, scale } };
  }
  const layout = compileGeoMap(spec, MAP_OPTIONS);
  const legend = isPoints ? layout.pointContinuousLegend : layout.continuousLegend;
  const key = isPoints ? layout.colorKeys?.points : layout.colorKeys?.features;
  if (!legend || !key) throw new Error(`Expected a legend and active color key for ${layer}`);
  const fills = isPoints
    ? layout.pointMarks.map(({ key, fill }) => [key, rgbColor(fill)])
    : layout.features.map(({ id, fill }) => [id, rgbColor(fill)]);
  const ids = isPoints ? ['Paris', 'Berlin', 'Warsaw'] : ['FR', 'DE', 'PL'];
  return { legend, key, fills, ids };
}

describe.each(mapCases)('compiled color for $name', ({ layer, format, domain, mid, mirrored }) => {
  it('matches gradient fills, the midpoint label and the marker to the same ramp', () => {
    const { legend, key, fills, ids } = compileColors(
      layer,
      format,
      { type: 'linear', domain, domainMid: mid, range: RAMP_COLORS },
      [mirrored[0], mid, mirrored[1]],
    );
    const { bar, ticks, colorStops } = legend;
    const positions = [0.25, 0.5, 0.75];
    const colors = positions.map(expectedRampColor);
    const center = bar.x + bar.width / 2;
    expect(fills).toEqual(ids.map((id, index) => [id, colors[index]]));
    expect(legend.mode).toBe('gradient');
    expect(positions.map((position) => sampleGradient(colorStops, position))).toEqual(colors);
    expect(ticks.filter(({ value }) => value === mid).map(({ label, x }) => [label, x])).toEqual([
      [String(mid), expect.closeTo(center, 6)],
    ]);
    expect(key).toMatchObject({
      kind: 'gradient',
      scale: { type: 'linear', domain, domainMid: mid },
      bar,
    });
    expect(geoColorKeyPosition(key, mid)).toEqual({
      x: expect.closeTo(center, 6),
      missing: false,
      outside: false,
    });
  });

  it('uses the first upper swatch at the midpoint and labels the class break', () => {
    const range = [schemeColors[0], schemeColors[2], schemeColors[4], schemeColors[6]];
    const scale: ScaleConfig = { domain, domainMid: mid, range };
    if (layer === 'points') scale.type = 'quantize';
    const { legend, key, fills, ids } = compileColors(layer, format, scale, [
      mid - 0.01,
      mid,
      mid + 0.01,
    ]);
    expect(legend.mode).toBe('binned');
    expect(legend.bins.map(({ color }) => rgbColor(color))).toEqual(range.map(rgbColor));
    expect(legend.ticks.filter(({ value }) => value === mid).map(({ label }) => label)).toEqual([
      String(mid),
    ]);
    expect(fills).toEqual([1, 2, 2].map((bin, index) => [ids[index], rgbColor(range[bin])]));
    expect(key.kind).toBe('binned');
    expect([key.classes[1]?.upper, key.classes[2]?.lower]).toEqual([mid, mid]);
    const upper = legend.bins[2];
    expect(geoColorKeyPosition(key, mid)).toEqual({
      x: expect.closeTo(upper.x + upper.width / 2, 6),
      missing: false,
      outside: false,
    });
  });
});

it('positions log key markers from the midpoint in the scale descriptor', () => {
  const key = {
    ...logMarkerKey,
    scale: { type: 'log', domain: [1, 1000], domainMid: 10 },
  } satisfies typeof logMarkerKey;
  expect([1, Math.sqrt(10), 10, 100, 1000].map((value) => geoColorKeyPosition(key, value))).toEqual(
    [20, 80, 140, 200, 260].map((x) => ({
      x: expect.closeTo(x, 6),
      missing: false,
      outside: false,
    })),
  );
});

describe.each(['features', 'points'])('domainMid validation for %s', (layer) => {
  function pathsFor(scale: Record<string, unknown>, type = 'quantitative') {
    const spec = colorValidationSpec(layer, scale, 2);
    if (layer === 'features' && spec.encoding.color) spec.encoding.color.type = type;
    if (layer === 'points' && spec.points?.color && 'field' in spec.points.color)
      spec.points.color.type = type;
    const errors: ValidationError[] = [];
    validateGeoMapSpec(spec, errors);
    return errors.map(({ path }) => path);
  }

  it.each([
    { name: 'NaN', scale: { scheme, domainMid: NaN } },
    { name: 'infinity', scale: { scheme, domainMid: Infinity } },
    { name: 'a numeric string', scale: { scheme, domainMid: '5' } },
    { name: 'null', scale: { scheme, domainMid: null } },
    { name: 'a sequential scheme', scale: { scheme: 'blue', domainMid: 5 } },
    { name: 'the default sequential palette', scale: { domainMid: 5 } },
    {
      name: 'authored threshold breaks',
      scale: { type: 'threshold', scheme, domain: [10, 30], domainMid: 20 },
    },
    { name: 'the authored lower endpoint', scale: { scheme, domain: [0, 60], domainMid: 0 } },
    { name: 'the authored upper endpoint', scale: { scheme, domain: [0, 60], domainMid: 60 } },
    {
      name: 'a value below the authored domain',
      scale: { scheme, domain: [0, 60], domainMid: -1 },
    },
    {
      name: 'a value above the authored domain',
      scale: { scheme, domain: [0, 60], domainMid: 61 },
    },
    { name: 'zero on a log scale', scale: { type: 'log', scheme, domainMid: 0 } },
    { name: 'a negative value on a log scale', scale: { type: 'log', scheme, domainMid: -1 } },
    { name: 'a nominal channel', scale: { range: RAMP_COLORS, domainMid: 5 }, type: 'nominal' },
  ])('reports exactly one domainMid error for $name', ({ scale, type }) => {
    const path = layer === 'features' ? '/encoding/color' : '/points/color';
    expect(pathsFor(scale, type)).toEqual([`${path}/scale/domainMid`]);
  });

  it.each([
    { name: 'a diverging scheme', scale: { scheme, domainMid: 5 } },
    { name: 'an authored range', scale: { range: RAMP_COLORS, domainMid: 5 } },
  ])('accepts domainMid with $name', ({ scale }) => {
    expect(pathsFor(scale)).toEqual([]);
  });
});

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

describe('authored midpoint ranges, class colors and validation', () => {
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
      colorKeys?.features?.classes.map(({ lower, upper, color }) => [
        lower,
        upper,
        rgbColor(color),
      ]),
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
    expect({ breaks: classes.breaks, bins: values.map(classes.binIndex) }).toEqual({
      breaks,
      bins,
    });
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
});
