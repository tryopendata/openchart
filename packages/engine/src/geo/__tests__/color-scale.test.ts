import { type EncodingChannel, resolveTheme, type ScaleConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { classScaleForChannel, resolveRampColors } from '../../legend/continuous';
import { resolveMapColorScale } from '../color-scale';
import { expectedRampColor, RAMP_COLORS, rgbColor } from './fixtures/color-regions';

const theme = resolveTheme({});
const color: EncodingChannel = { field: 'rate', type: 'quantitative' };

function rampFor(values: number[], scale: ScaleConfig) {
  const result = resolveMapColorScale(
    values,
    { ...color, scale: { range: RAMP_COLORS, ...scale } },
    theme,
    'quantize',
  );
  expect(result?.kind).toBe('continuous');
  if (result?.kind !== 'continuous') throw new Error('Expected a continuous map ramp');
  expect(result.ramp.type).toBe(scale.type);
  return result.ramp;
}

describe('map color scale resolution', () => {
  it.each([
    { name: 'no observations', values: [] },
    { name: 'only non-finite observations', values: [NaN, Infinity, -Infinity] },
  ])('gives no scale for $name even with an authored domain', ({ values }) => {
    expect(
      resolveMapColorScale(
        values,
        { ...color, scale: { type: 'linear', domain: [0, 100] } },
        theme,
        'quantize',
      ),
    ).toBeUndefined();
  });

  const classedCases: Array<{
    name: string;
    scale?: ScaleConfig;
    defaultClassing: 'quantize' | 'quantile';
  }> = [
    { name: 'the quantize default', defaultClassing: 'quantize' },
    { name: 'the quantile default', defaultClassing: 'quantile' },
    { name: 'authored quantile', scale: { type: 'quantile' }, defaultClassing: 'quantize' },
    { name: 'authored quantize', scale: { type: 'quantize' }, defaultClassing: 'quantile' },
    {
      name: 'authored threshold',
      scale: { type: 'threshold', domain: [10, 30] },
      defaultClassing: 'quantize',
    },
  ];

  it.each(classedCases)('preserves classed colors and boundaries for $name', ({
    scale,
    defaultClassing,
  }) => {
    const values = [0, 4, 10, 30, 100];
    const channel = { ...color, scale: { range: RAMP_COLORS, ...scale } };
    const result = resolveMapColorScale(values, channel, theme, defaultClassing);
    expect(result?.kind).toBe('classed');
    if (result?.kind !== 'classed') throw new Error('Expected a classed map scale');
    const expected = classScaleForChannel(
      values,
      { ...channel, scale: { type: defaultClassing, ...channel.scale } },
      theme,
    );
    const probes = [-1, ...values, ...expected.breaks, 101, NaN];
    const describeClasses = ({ breaks, colors, binIndex, color }: typeof expected) => ({
      breaks,
      colors,
      assignments: probes.map((value) => [binIndex(value), color(value)]),
    });
    expect(describeClasses(result.classes)).toEqual(describeClasses(expected));
  });

  it('maps a linear domain through every RGB segment', () => {
    const ramp = rampFor([0, 100], { type: 'linear' });
    const probes = [0, 25, 50, 75, 100];
    const positions = [0, 0.25, 0.5, 0.75, 1];
    expect(probes.map((value) => ramp.position(value))).toEqual(positions);
    expect(probes.map((value) => rgbColor(ramp.color(value)))).toEqual(
      positions.map(expectedRampColor),
    );
  });

  it('colors log decades at equal intervals along the ramp', () => {
    const ramp = rampFor([1, 1000], { type: 'log' });
    expect(ramp.position(10)).toBeCloseTo(1 / 3, 10);
    expect(ramp.position(100)).toBeCloseTo(2 / 3, 10);
    expect([1, 10, 100, 1000].map((value) => rgbColor(ramp.color(value)))).toEqual(
      [0, 1 / 3, 2 / 3, 1].map(expectedRampColor),
    );
  });

  it('colors a square-root midpoint at half the ramp', () => {
    const ramp = rampFor([0, 100], { type: 'sqrt' });
    expect(ramp.position(25)).toBeCloseTo(0.5, 10);
    expect(rgbColor(ramp.color(25))).toBe(expectedRampColor(0.5));
  });

  it('uses the authored power exponent for position and color', () => {
    const ramp = rampFor([0, 100], { type: 'pow', exponent: 2 });
    expect(ramp.exponent).toBe(2);
    expect(ramp.position(50)).toBeCloseTo(0.25, 10);
    expect(rgbColor(ramp.color(50))).toBe(expectedRampColor(0.25));
  });

  it('uses a linear mapping for power with the default exponent', () => {
    const power = rampFor([0, 100], { type: 'pow' });
    const linear = rampFor([0, 100], { type: 'linear' });
    const samples = (ramp: typeof linear) =>
      [0, 25, 50, 75, 100].map((value) => [ramp.position(value), ramp.color(value)]);
    expect(samples(power)).toEqual(samples(linear));
  });

  const domainCases: Array<{ name: string; scale: ScaleConfig; domain: [number, number] }> = [
    { name: 'an authored domain', scale: { domain: [1, 101] }, domain: [1, 101] },
    { name: 'an authored minimum', scale: { domainMin: 0 }, domain: [0, 70] },
    { name: 'an authored maximum', scale: { domainMax: 100 }, domain: [20, 100] },
    { name: 'the finite data extent', scale: {}, domain: [20, 70] },
  ];

  it.each(domainCases)('sets the ramp endpoints from $name', ({ scale, domain }) => {
    const ramp = rampFor([70, NaN, 20, Infinity, 35], { type: 'linear', ...scale });
    expect(ramp.domain).toEqual(domain);
    expect(domain.map((value) => ramp.position(value))).toEqual([0, 1]);
  });

  it('uses the end colors outside the domain even with clamp disabled', () => {
    const ramp = rampFor([1, 1000], { type: 'log', domain: [10, 100], clamp: false });
    const probes = [-1, 0, 1, 1000];
    expect(probes.map((value) => ramp.position(value))).toEqual([0, 0, 0, 1]);
    expect(probes.map((value) => rgbColor(ramp.color(value)))).toEqual(
      [0, 0, 0, 1].map(expectedRampColor),
    );
  });

  it('uses position zero and the first color for non-finite values', () => {
    const ramp = rampFor([0, 100], { type: 'linear' });
    expect(
      [NaN, Infinity, -Infinity].map((value) => [
        ramp.position(value),
        rgbColor(ramp.color(value)),
      ]),
    ).toEqual([0, 0, 0].map((position) => [position, expectedRampColor(position)]));
  });

  it('uses the middle color for every finite value on a constant domain', () => {
    const ramp = rampFor([7, 7], { type: 'linear' });
    expect(ramp.domain).toEqual([7, 7]);
    expect([6, 7, 8, NaN].map((value) => ramp.position(value))).toEqual([0.5, 0.5, 0.5, 0]);
    expect([6, 7, 8].map((value) => rgbColor(ramp.color(value)))).toEqual(
      [0.5, 0.5, 0.5].map(expectedRampColor),
    );
  });

  it('uses a single authored color at every position', () => {
    const ramp = rampFor([0, 100], { type: 'linear', range: ['#478c79'] });
    expect([0, 50, 100].map((value) => rgbColor(ramp.color(value)))).toEqual(
      Array.from({ length: 3 }, () => expectedRampColor(0.5)),
    );
  });

  it.each([
    { name: 'explicit range ahead of the scheme', scale: { range: RAMP_COLORS, scheme: 'orange' } },
    { name: 'named scheme ahead of the default', scale: { scheme: 'orange' } },
    { name: 'theme default when no palette is authored', scale: {} },
  ])('uses the $name and reverses its stops on request', ({ scale }) => {
    const channel: EncodingChannel = { ...color, scale: { type: 'linear', ...scale } };
    const colors = resolveRampColors(channel, theme).map(rgbColor);
    for (const reverse of [false, true]) {
      const result = resolveMapColorScale(
        [0, 100],
        { ...channel, scale: { ...channel.scale, reverse } },
        theme,
        'quantize',
      );
      expect(result?.kind).toBe('continuous');
      if (result?.kind !== 'continuous') throw new Error('Expected a continuous map ramp');
      const expected = reverse ? [...colors].reverse() : colors;
      expect(result.ramp.stops.map(({ color }) => rgbColor(color))).toEqual(expected);
      expect([0, 100].map((value) => rgbColor(result.ramp.color(value)))).toEqual([
        expected[0],
        expected.at(-1),
      ]);
    }
  });

  it('publishes ascending stops whose colors agree with log-scaled values at those offsets', () => {
    const ramp = rampFor([1, 1000], { type: 'log' });
    const offsets = ramp.stops.map(({ offset }) => offset);
    expect(offsets).toEqual([0, 0.5, 1]);
    expect(ramp.stops.map(({ color }) => rgbColor(color))).toEqual(
      offsets.map((offset) => rgbColor(ramp.color(1000 ** offset))),
    );
  });

  it('labels both exact endpoints and a short ascending set of round interior values', () => {
    const { ticks } = rampFor([3, 97], { type: 'linear' });
    expect([ticks[0], ticks.at(-1)]).toEqual([3, 97]);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.length).toBeLessThanOrEqual(7);
    expect(ticks).toEqual([...new Set(ticks)].sort((a, b) => a - b));
    expect(ticks.slice(1, -1).every((tick) => tick % 5 === 0)).toBe(true);
  });
});
