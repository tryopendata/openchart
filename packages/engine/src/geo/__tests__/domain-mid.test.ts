import { type EncodingChannel, resolveTheme, type ScaleConfig } from '@opendata-ai/openchart-core';
import { tickStep } from 'd3-array';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { resolveRampColors, sampleRampColors } from '../../legend/continuous';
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
  expect(actual.features.map((f) => f.fill)).toEqual(control.features.map((f) => f.fill));
  expect(actual.legend).toEqual(control.legend);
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
