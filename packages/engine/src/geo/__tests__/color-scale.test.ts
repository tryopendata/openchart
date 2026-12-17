import { type EncodingChannel, resolveTheme, type ScaleConfig } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { classScaleForChannel, resolveRampColors } from '../../legend/continuous';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { resolveMapColorScale } from '../color-scale';
import { compileGeoMap } from '../compile-geo-map';
import { mapColorLegendContent } from '../legend-semantics';
import {
  colorRegions,
  colorValidationSpec,
  expectedRampColor,
  MAP_OPTIONS,
  pointRegions,
  RAMP_COLORS,
  rgbColor,
} from './fixtures/color-regions';
import { mapCompileErrors } from './fixtures/rejection';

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

it('paints point classes and labels their breaks using the authored type or default quantile', () => {
  const [first, , third] = RAMP_COLORS;
  const cases = [
    { type: 'threshold', domain: [50], breaks: [50], fills: [first, first, third] },
    { type: 'quantize', breaks: [20, 40], fills: [first, third, third] },
    { type: 'quantile', breaks: [32, expect.closeTo(48 + 2 / 3)], fills: RAMP_COLORS },
    { type: undefined, breaks: [32, expect.closeTo(48 + 2 / 3)], fills: RAMP_COLORS },
  ] as const;

  for (const testCase of cases) {
    const { type, breaks, fills } = testCase;
    const domain = 'domain' in testCase ? [...testCase.domain] : undefined;
    const spec = pointRegions(type);
    if (!spec.points?.color || !('field' in spec.points.color))
      throw new Error('Expected a point color channel');
    spec.points.color.scale = { type, domain, range: RAMP_COLORS };
    spec.points.data = spec.points.data.map((row, index) => ({
      ...row,
      volume: [0, 48, 50][index],
    }));
    const { pointMarks, pointContinuousLegend } = compileGeoMap(spec, MAP_OPTIONS);
    expect({
      fills: pointMarks.map(({ key, fill }) => [key, fill]),
      breaks: pointContinuousLegend?.ticks.map(({ value }) => value),
    }).toEqual({
      fills: ['Paris', 'Berlin', 'Warsaw'].map((key, index) => [key, fills[index]]),
      breaks,
    });
  }
});

it('uses the authored point threshold for the frozen key and in-between playback fills', () => {
  const spec = pointRegions('threshold');
  if (!spec.points?.color || !('field' in spec.points.color))
    throw new Error('Expected a point color channel');
  spec.points.color.scale = { type: 'threshold', domain: [50], range: RAMP_COLORS };
  spec.points.time = { field: 'year', type: 'quantitative' };
  const { data } = spec.points;
  spec.points.data = [2020, 2021].flatMap((year) =>
    data.map((row, index) => ({ ...row, year, volume: [100 * (year - 2020), 48, 50][index] })),
  );
  const playback = compileGeoMapPlayback(spec, MAP_OPTIONS);
  expect(playback.base.pointContinuousLegend?.ticks.map(({ value }) => value)).toEqual([50]);
  expect(Object.fromEntries(playback.pointsAt(0.5).map(({ key, fill }) => [key, fill]))).toEqual({
    Paris: RAMP_COLORS[2],
    Berlin: RAMP_COLORS[0],
    Warsaw: RAMP_COLORS[2],
  });
});

it('keeps distinct log key labels across widths and font sizes', () => {
  const values = [0.001, 0.0034, 0.01];
  const channel: EncodingChannel = {
    field: 'rate',
    type: 'quantitative',
    scale: { type: 'log', range: RAMP_COLORS },
  };
  for (const small of [12, 14]) {
    const theme = resolveTheme({ fonts: { sizes: { small, axisTick: small } } });
    const scale = resolveMapColorScale(values, channel, theme, 'quantize');
    for (const availableWidth of [330, 360, 680]) {
      const wide = availableWidth === 680;
      const barWidth = wide ? 220 : 160;
      const legend = mapColorLegendContent(values, channel, scale, theme, availableWidth);
      expect(legend).toEqual({
        mode: 'gradient',
        barWidth,
        barHeight: 10,
        bins: [],
        colorStops: RAMP_COLORS.map((color, index) => ({ color, offset: index / 2 })),
        labelRows: 1,
        ticks: [
          { value: 0.001, label: '0.001', x: 0, anchor: 'start' },
          ...(wide
            ? [
                {
                  value: 0.002,
                  label: '0.002',
                  x: expect.closeTo(barWidth * Math.log10(2)),
                  anchor: 'middle',
                },
              ]
            : []),
          {
            value: 0.004,
            label: '0.004',
            x: expect.closeTo(barWidth * Math.log10(4)),
            anchor: 'middle',
          },
          { value: 0.01, label: '0.01', x: barWidth, anchor: 'end' },
        ],
      });
    }
  }
});

it('deduplicates a compiled key against the low and high labels while retaining the midpoint', () => {
  const spec = colorRegions({ type: 'linear', domainMid: 0.03 }, [0, 0.04, 0.1]);
  if (!spec.encoding.color) throw new Error('Expected a feature color channel');
  spec.encoding.color.format = '.1f';
  const legend = compileGeoMap(spec, MAP_OPTIONS).continuousLegend;
  expect(legend?.ticks.map(({ value, label }) => [value, label])).toEqual([
    [0, '0.0'],
    [0.03, '0.0'],
    [0.1, '0.1'],
  ]);
});

it('drops repeated labels after keeping the first interior tick with that label', () => {
  const spec = colorRegions({ type: 'linear' }, [0, 0.09, 0.23]);
  if (!spec.encoding.color) throw new Error('Expected a feature color channel');
  spec.encoding.color.format = '.1f';
  const legend = compileGeoMap(spec, MAP_OPTIONS).continuousLegend;
  expect(legend?.ticks.map(({ value, label }) => [value, label])).toEqual([
    [0, '0.0'],
    [0.05, '0.1'],
    [0.23, '0.2'],
  ]);
});

it('exposes tidy linear tick values from the ramp through the compiled key', () => {
  const values = [0.12, 0.33, 0.41];
  const spec = colorRegions({ type: 'linear' }, values);
  const channel = spec.encoding.color;
  if (!channel) throw new Error('Expected a feature color channel');
  const scale = resolveMapColorScale(values, channel, resolveTheme(), 'quantize');
  expect({
    rampTicks: scale?.kind === 'continuous' ? scale.ramp.ticks : undefined,
    keyTicks: compileGeoMap(spec, MAP_OPTIONS).continuousLegend?.ticks.map(({ value }) => value),
  }).toEqual({
    rampTicks: [0.12, 0.2, 0.3, 0.4, 0.41],
    keyTicks: [0.12, 0.2, 0.3, 0.41],
  });
});

it('wraps crowded class labels into rows and preserves their anchors', () => {
  const spec = colorRegions(
    { type: 'threshold', domain: [15100, 15200, 15300, 15400, 15500] },
    [0, 10, 100],
  );
  if (!spec.encoding.color) throw new Error('Expected a feature color channel');
  spec.encoding.color.format = '.2f';
  const legend = compileGeoMap(spec, { ...MAP_OPTIONS, width: 330 }).continuousLegend;
  expect({
    width: legend?.bar.width,
    labels: legend?.ticks.map(({ label, anchor, offsetY }) => [label, anchor, offsetY ?? 0]),
  }).toEqual({
    width: 160,
    labels: [
      ['15100.00', 'middle', 0],
      ['15200.00', 'middle', 16],
      ['15300.00', 'middle', 32],
      ['15400.00', 'middle', 0],
      ['15500.00', 'middle', 16],
    ],
  });
});

describe.each(['features', 'points'])('map color on %s', (layer) => {
  const path = layer === 'features' ? '/encoding/color/scale' : '/points/color/scale';
  const specWith = (scale: Record<string, unknown>) => colorValidationSpec(layer, scale, 2);
  const layoutFor = (scale: Record<string, unknown>) => {
    const { measureText: _measureText, ...layout } = compileGeoMap(specWith(scale), MAP_OPTIONS);
    return layout;
  };
  const errorsFor = (scale: Record<string, unknown>) => {
    const errors: ValidationError[] = [];
    validateGeoMapSpec(specWith(scale), errors);
    return errors;
  };

  it.each([
    { exponent: 0, code: 'INVALID_VALUE' },
    { exponent: -2, code: 'INVALID_VALUE' },
    { exponent: '2', code: 'INVALID_TYPE' },
    { exponent: Infinity, code: 'INVALID_TYPE' },
  ])('rejects a pow exponent of $exponent', ({ exponent, code }) => {
    expect(errorsFor({ type: 'pow', exponent })).toEqual([
      {
        path: `${path}/exponent`,
        code,
        message: `Power exponent for "${layer === 'features' ? 'rate' : 'volume'}" must be a finite number above zero.`,
        suggestion: 'Correct or omit this scale setting.',
      },
    ]);
  });

  it.each([
    'quantize',
    'quantile',
    'threshold',
    undefined,
  ])('ignores unordered bounds and rejects non-finite ones on the %s class scale', (type) => {
    const scale = { type, range: RAMP_COLORS };
    const expected = layoutFor(scale);
    const unordered = [
      { ...scale, domainMin: 10, domainMax: 5 },
      { ...scale, domainMin: 10, domainMax: 10 },
    ];
    const malformed = [
      { ...scale, domainMax: '50' },
      { ...scale, domainMin: -Infinity, domainMax: Infinity },
      { ...scale, domainMin: NaN, domainMax: NaN },
    ];
    expect([...unordered, ...malformed].map(errorsFor)).toEqual([[], [], [], [], []]);
    const quantize = type === 'quantize' || (type === undefined && layer === 'features');
    expect(unordered.map(layoutFor)).toEqual(
      unordered.map(() =>
        quantize
          ? {
              ...expected,
              warnings: [
                ...expected.warnings,
                expect.objectContaining({ code: 'SCALE_BOUND_IGNORED' }),
              ],
            }
          : expected,
      ),
    );
    expect(malformed.map((bounds) => mapCompileErrors(specWith(bounds), MAP_OPTIONS))).toEqual([
      [`Expected number at ${path}/domainMax, got "50"`],
      [
        `Expected number at ${path}/domainMin, got -Infinity`,
        `Expected number at ${path}/domainMax, got Infinity`,
      ],
      [
        `Expected number at ${path}/domainMin, got NaN`,
        `Expected number at ${path}/domainMax, got NaN`,
      ],
    ]);
  });

  it('applies one-sided bounds when centering quantize classes on a midpoint', () => {
    const scale = { type: 'quantize', domainMid: 20, range: RAMP_COLORS };
    const withBounds = { ...scale, domainMin: -1000, domainMax: 1000 };
    expect(errorsFor(withBounds)).toEqual([]);
    expect(layoutFor(withBounds)).toEqual(layoutFor({ ...scale, domain: [-1000, 1000] }));
  });

  it('rejects a class range that is not an array and paints a mixed one with the default palette', () => {
    const scale = { type: 'quantile' };
    const single = { ...scale, range: '#dddddd' };
    const mixed = { ...scale, range: ['#dddddd', 1] };
    expect([single, mixed].map(errorsFor)).toEqual([[], []]);
    expect(mapCompileErrors(specWith(single), MAP_OPTIONS)).toEqual([
      `Expected array at ${path}/range, got "#dddddd"`,
    ]);
    expect(layoutFor(mixed)).toEqual(layoutFor(scale));
  });

  it.each([
    'var(--a)',
    'currentColor',
  ])('rejects %s on a ramp while preserving it on a class swatch', (color) => {
    const range = ['#102040', color, 'transparent'];
    expect(errorsFor({ type: 'linear', range })).toEqual([
      {
        path: `${path}/range`,
        code: 'INVALID_VALUE',
        message: `Color ${JSON.stringify(color)} cannot be interpolated.`,
        suggestion: 'Use a color such as a hex, RGB, HSL or named color.',
      },
    ]);
    const classed = { type: 'quantile', range };
    expect(errorsFor(classed)).toEqual([]);
    expect(
      errorsFor({
        type: 'linear',
        range: ['navy', 'rgb(0, 0, 0)', 'rgba(255, 255, 255, 0)', 'transparent'],
      }),
    ).toEqual([]);
    const { continuousLegend, pointContinuousLegend } = compileGeoMap(
      specWith(classed),
      MAP_OPTIONS,
    );
    const legend = layer === 'features' ? continuousLegend : pointContinuousLegend;
    expect(legend?.bins.map((bin) => bin.color)).toEqual(range);
  });
});
