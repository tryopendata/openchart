import type {
  ContinuousLegendLayout,
  GeoMapLayout,
  ScaleConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { classScaleForChannel } from '../../legend/continuous';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { geoColorKeyPosition } from '../color-key';
import { compileGeoMapFrame } from '../compile-geo-map';
import {
  colorRegions,
  colorValidationSpec,
  expectedRampColor,
  invalidScales,
  logMarkerKey,
  MAP_OPTIONS,
  maxRgbDifference,
  pointRegions,
  RAMP_COLORS,
  rampPeriods,
  rampPlaybackSpec,
  rgbColor,
  sampleGradient,
} from './fixtures/color-regions';

const featureFills = ({ features }: GeoMapLayout) =>
  Object.fromEntries(features.map(({ id, fill }) => [id, rgbColor(fill)]));

function colorLegend(layout: GeoMapLayout): ContinuousLegendLayout {
  expect(layout.continuousLegend).not.toBeNull();
  if (!layout.continuousLegend) throw new Error('Expected a feature color legend');
  return layout.continuousLegend;
}

describe('continuous color on map features', () => {
  it.each<['linear' | 'log', number[], number]>([
    ['linear', [0, 10, 100], 0.1],
    ['log', [1, 10, 1000], 1 / 3],
  ])('colors every feature with a %s ramp even when two values share a quantize class', (type, values, position) => {
    const classed = compileGeoMap(colorRegions({}, values), MAP_OPTIONS);
    expect(classed.features[0].fill).toBe(classed.features[1].fill);
    expect(featureFills(compileGeoMap(colorRegions({ type }, values), MAP_OPTIONS))).toEqual({
      FR: expectedRampColor(0),
      DE: expectedRampColor(position),
      PL: expectedRampColor(1),
    });
  });

  it('uses the authored domain for feature fills and clamps values at its ends', () => {
    const layout = compileGeoMap(
      colorRegions({ type: 'linear', domain: [20, 100] }, [10, 40, 120]),
      MAP_OPTIONS,
    );
    expect(featureFills(layout)).toEqual({
      FR: expectedRampColor(0),
      DE: expectedRampColor(0.25),
      PL: expectedRampColor(1),
    });
  });

  it('leaves all continuous features without a swatch class index', () => {
    const layout = compileGeoMap(colorRegions({ type: 'linear' }, [0, 10, 100]), MAP_OPTIONS);
    expect(layout.features.map(({ id, binIndex }) => [id, binIndex])).toEqual([
      ['FR', undefined],
      ['DE', undefined],
      ['PL', undefined],
    ]);
  });

  it('keeps the default quantize fills, swatches and breaks when no type is authored', () => {
    const values = [0, 10, 100];
    const spec = colorRegions({}, values);
    const layout = compileGeoMap(spec, MAP_OPTIONS);
    const classes = classScaleForChannel(
      values,
      { field: 'rate', type: 'quantitative', scale: { type: 'quantize', range: RAMP_COLORS } },
      layout.theme,
    );
    const legend = colorLegend(layout);
    expect(layout.features.map(({ id, fill, binIndex }) => [id, fill, binIndex])).toEqual([
      ['FR', classes.color(0), classes.binIndex(0)],
      ['DE', classes.color(10), classes.binIndex(10)],
      ['PL', classes.color(100), classes.binIndex(100)],
    ]);
    expect(legend.mode).toBe('binned');
    expect(legend.bins.map(({ color }) => color)).toEqual(classes.colors);
    expect(legend.ticks.map(({ value }) => value)).toEqual(classes.breaks);
    expect(legend.colorStops).toEqual([]);
  });

  it('renders every region as no data when the field has no finite value', () => {
    const layout = compileGeoMap(
      {
        ...colorRegions({ type: 'linear', domain: [0, 100] }, [null, 'missing', NaN]),
        colorKey: { activeValue: true, distribution: true },
      },
      MAP_OPTIONS,
    );
    expect(layout.features.map(({ id, noData, binIndex }) => [id, noData, binIndex])).toEqual([
      ['FR', true, undefined],
      ['DE', true, undefined],
      ['PL', true, undefined],
    ]);
    expect(layout.continuousLegend).toBeNull();
    expect(layout.colorKeys?.features).toBeUndefined();
  });

  it('keeps the region and exact value in a tooltip without a class-range row', () => {
    const spec = colorRegions({ type: 'linear' }, [0, 50, 100]);
    const layout = compileGeoMap(spec, MAP_OPTIONS);
    expect(
      layout.tooltipDescriptors.get('DE')?.fields.map(({ label, value }) => [label, value]),
    ).toEqual([
      ['Region', 'Germany'],
      ['rate', '50'],
    ]);
  });

  it('describes the continuous ramp with its domain endpoints in alt text', () => {
    const layout = compileGeoMap(
      colorRegions({ type: 'linear', domain: [5, 90] }, [0, 50, 100]),
      MAP_OPTIONS,
    );
    expect(layout.a11y.altText).toMatch(/Color ramp from 5 to 90\b/);
    expect(layout.a11y.altText).not.toContain('Color ranges:');
  });
});

describe('continuous map color key', () => {
  it.each(['top', 'right'] satisfies Array<
    'top' | 'right'
  >)('draws a %s gradient key with the authored endpoints and transformed ticks', (position) => {
    const layout = compileGeoMap(
      { ...colorRegions({ type: 'log', domain: [1, 1000] }, [2, 10, 900]), legend: { position } },
      MAP_OPTIONS,
    );
    const { mode, bar, bounds, bins, colorStops, ticks } = colorLegend(layout);
    expect(mode).toBe('gradient');
    expect(bins).toEqual([]);
    expect(colorStops.map(({ offset, color }) => [offset, rgbColor(color)])).toEqual([
      [0, expectedRampColor(0)],
      [0.5, expectedRampColor(0.5)],
      [1, expectedRampColor(1)],
    ]);
    expect(ticks.map(({ value }) => value)).toEqual([1, 10, 100, 1000]);
    expect(bar.width).toBeGreaterThan(bar.height);
    expect(bar.width).toBeCloseTo(bounds.width, 6);
    // The key sits clear of the map on its own side.
    const clearance = {
      top: layout.area.y - (bounds.y + bounds.height),
      right: bar.x - (layout.area.x + layout.area.width),
    };
    expect(clearance[position]).toBeGreaterThanOrEqual(0);
    for (const { x, value } of ticks)
      expect(x).toBeCloseTo(bar.x + (Math.log10(value) / 3) * bar.width, 6);
  });

  it('matches every feature fill when the gradient is sampled at its transformed position', () => {
    const layout = compileGeoMap(colorRegions({ type: 'log' }, [1, 10, 1000]), MAP_OPTIONS);
    const { colorStops } = colorLegend(layout);
    const positions = new Map([
      ['FR', 0],
      ['DE', 1 / 3],
      ['PL', 1],
    ]);
    expect(layout.features.map(({ id }) => id)).toEqual([...positions.keys()]);
    for (const { id, fill } of layout.features) {
      const position = positions.get(String(id));
      if (position === undefined) throw new Error(`Unexpected feature ${id}`);
      expect(maxRgbDifference(fill, sampleGradient(colorStops, position))).toBeLessThanOrEqual(1);
    }
  });
  it('gives the active-value marker the authored log domain and the same bar as the legend', () => {
    const layout = compileGeoMap(
      {
        ...colorRegions({ type: 'log', domain: [1, 1000] }, [2, 10, 900]),
        colorKey: { activeValue: true },
      },
      MAP_OPTIONS,
    );
    const key = layout.colorKeys?.features;
    const { bar } = colorLegend(layout);
    expect(key).toMatchObject({ kind: 'gradient', scale: { type: 'log', domain: [1, 1000] }, bar });
    if (!key) throw new Error('Expected an active feature color key');
    const marker = geoColorKeyPosition(key, 10);
    expect(marker).toEqual({ x: expect.any(Number), missing: false, outside: false });
    expect(marker.x).toBeCloseTo(bar.x + bar.width / 3, 6);
    expect(geoColorKeyPosition(key, 1500)).toEqual({
      x: bar.x + bar.width,
      missing: false,
      outside: true,
    });
  });

  it('positions a log marker by its scale descriptor even when the legacy domain differs', () => {
    const marker = geoColorKeyPosition(logMarkerKey, 100);
    expect(marker).toEqual({ x: expect.any(Number), outside: false, missing: false });
    expect(marker.x).toBeCloseTo(180, 6);
  });

  it('counts only joined finite values in 24 equal log-position bins', () => {
    const spec = colorRegions({ type: 'log', domain: [1, 1000] }, ['12', 1500, null]);
    const layout = compileGeoMap(
      {
        ...spec,
        data: [...spec.data, { id: 'unmatched', rate: 100 }],
        colorKey: { distribution: true },
      },
      MAP_OPTIONS,
    );
    const key = layout.colorKeys?.features;
    expect(key?.classes.map(({ count }) => count)).toEqual(
      Array.from({ length: 24 }, (_, index) => (index === 8 || index === 23 ? 1 : 0)),
    );
    expect(key?.missing).toBe(1);
    expect(key?.distributionBounds?.width).toBeGreaterThan(0);
    if (!key) throw new Error('Expected a feature distribution');
    const first = key.classes[0];
    expect(first.width).toBeGreaterThan(0);
    for (const [index, bin] of key.classes.entries()) {
      expect(bin.width).toBeCloseTo(first.width, 6);
      expect(bin.x).toBeCloseTo(first.x + index * first.width, 6);
      const middle = expectedRampColor((index + 0.5) / 24);
      const edge = expectedRampColor((index + 1) / 24);
      expect(maxRgbDifference(bin.color, middle)).toBeLessThanOrEqual(
        maxRgbDifference(middle, edge) + 1,
      );
    }
  });
});

describe('quantitative point color', () => {
  it.each<[ScaleConfig['type'], string, string[]]>([
    ['sqrt', 'gradient', [0, 0.3, 1].map(expectedRampColor)],
    [undefined, 'binned', RAMP_COLORS.map(rgbColor)],
  ])('draws the point scale with type %s as a %s key with matching fills', (type, mode, fills) => {
    const layout = compileGeoMap(pointRegions(type), MAP_OPTIONS);
    expect(layout.pointMarks.map(({ key, fill }) => [key, rgbColor(fill)])).toEqual(
      ['Paris', 'Berlin', 'Warsaw'].map((city, index) => [city, fills[index]]),
    );
    expect(layout.pointContinuousLegend?.mode).toBe(mode);
  });
});

it('uses the extent across both periods when compiling individual map frames', () => {
  const colorRows = rampPeriods.flatMap(({ data }) => data);
  const frames = rampPeriods.map((period) =>
    compileGeoMapFrame(period, MAP_OPTIONS, { colorRows }),
  );
  expect(
    frames.map((frame) => {
      const { ticks } = colorLegend(frame);
      return [ticks[0]?.value, ticks.at(-1)?.value];
    }),
  ).toEqual([
    [0, 100],
    [0, 100],
  ]);
  expect(frames.map(featureFills)).toEqual([
    { FR: expectedRampColor(0), DE: expectedRampColor(0.25), PL: expectedRampColor(0.4) },
    { FR: expectedRampColor(0.6), DE: expectedRampColor(0.25), PL: expectedRampColor(1) },
  ]);
});

it('paints in-between playback values with the frozen continuous ramp', () => {
  const playback = compileGeoMapPlayback(rampPlaybackSpec, MAP_OPTIONS);
  const fills = playback
    .fillsAt(0.5)
    .map(({ key, fill, binIndex, noData }) => [key, { fill: rgbColor(fill), binIndex, noData }]);
  expect(Object.fromEntries(fills)).toEqual({
    FR: { fill: expectedRampColor(0.3), binIndex: undefined, noData: false },
    DE: { fill: expectedRampColor(0.25), binIndex: undefined, noData: false },
    PL: { fill: expectedRampColor(0.7), binIndex: undefined, noData: false },
  });
});

it('seeds the GIF palette with 32 evenly spaced ramp colors and the no-data fill', () => {
  const playback = compileGeoMapPlayback(rampPlaybackSpec, MAP_OPTIONS);
  expect(new Set(playback.paletteColors().map(rgbColor))).toEqual(
    new Set([
      ...Array.from({ length: 32 }, (_, index) => expectedRampColor(index / 31)),
      rgbColor('#e2ded5'),
    ]),
  );
});

describe.each(['features', 'points'])('quantitative scale validation for %s', (layer) => {
  function errorsFor(
    scale: Record<string, unknown>,
    value: number | string = 2,
  ): ValidationError[] {
    const errors: ValidationError[] = [];
    validateGeoMapSpec(colorValidationSpec(layer, scale, value), errors);
    return errors;
  }

  it.each(invalidScales)('rejects $name with one error at its scale path', ({
    scale,
    value,
    rule,
  }) => {
    const errors = errorsFor(scale, value);
    const channel = layer === 'features' ? '/encoding/color' : '/points/color';
    const field = layer === 'features' ? 'rate' : 'volume';
    const expected = {
      log: {
        path: `${channel}/scale/type`,
        message: `Log color scale for "${field}" requires positive values and bounds.`,
      },
      ends: {
        path: `${channel}/scale`,
        message: `domainMin (${scale.domainMin}) must be below domainMax (${scale.domainMax}) for "${field}".`,
      },
    };
    expect(errors.map(({ path, message }) => ({ path, message }))).toEqual([expected[rule]]);
  });

  it.each(['linear', 'log', 'sqrt', 'pow'])('accepts a %s ramp over positive data', (type) => {
    expect(errorsFor({ type, domainMin: 1, domainMax: 100 })).toEqual([]);
  });
});

describe('continuous map color regressions', () => {
  it('keeps gradient key labels on one row, dropping an interior tick that would touch an end', () => {
    const legend = compileGeoMap(colorRegions({ type: 'linear' }, [100, 40000, 79400]), {
      width: 420,
      height: 320,
    }).continuousLegend;
    if (!legend) throw new Error('Expected a gradient key');
    expect(legend.ticks.map((tick) => tick.offsetY ?? 0)).toEqual(legend.ticks.map(() => 0));
    expect([legend.ticks[0].value, legend.ticks.at(-1)?.value]).toEqual([100, 79400]);
    expect(legend.ticks.map((tick) => tick.value)).not.toContain(60000);
  });

  it('uses one power ramp for playback point fills, their side key and their marker', () => {
    const spec = pointRegions('pow');
    const { points } = spec;
    if (!points?.color || !('field' in points.color)) throw new Error('Expected point colors');
    const playback = compileGeoMapPlayback(
      {
        ...spec,
        legend: { position: 'right' },
        colorKey: { activeValue: true },
        points: {
          ...points,
          color: { ...points.color, scale: { ...points.color.scale, exponent: 2 } },
          time: { field: 'year', type: 'quantitative' },
          data: [2020, 2021].flatMap((year) =>
            points.data.map((row, index) => ({
              ...row,
              year,
              volume: year === 2020 ? [0, 20, 100][index] : [40, 80, 60][index],
            })),
          ),
        },
      },
      MAP_OPTIONS,
    );
    const key = playback.base.colorKeys?.points;
    const legend = playback.base.pointContinuousLegend;
    if (!key?.bar || !legend) throw new Error('Expected an active point key');
    expect({ position: legend.position, bar: key.bar, scale: key.scale }).toEqual({
      position: 'right',
      bar: { ...legend.bar, width: legend.bounds.width },
      scale: { type: 'pow', exponent: 2, domain: [0, 100] },
    });
    expect(geoColorKeyPosition(key, 50)).toEqual({
      x: key.bar.x + key.bar.width / 4,
      missing: false,
      outside: false,
    });
    expect(
      Object.fromEntries(
        playback
          .pointsAt(0.5)
          .map(({ key, fill, ariaLabel, presence, r }) => [
            key,
            { fill: rgbColor(fill), ariaLabel, presence, r },
          ]),
      ),
    ).toEqual({
      Paris: { fill: expectedRampColor(0.04), ariaLabel: 'Paris', presence: 1, r: 5 },
      Berlin: { fill: expectedRampColor(0.25), ariaLabel: 'Berlin', presence: 1, r: 5 },
      Warsaw: { fill: expectedRampColor(0.64), ariaLabel: 'Warsaw', presence: 1, r: 5 },
    });
    const { theme, continuousLegend } = playback.base;
    expect(new Set(playback.paletteColors().map(rgbColor))).toEqual(
      new Set([
        ...(continuousLegend?.bins.map(({ color }) => rgbColor(color)) ?? []),
        rgbColor(theme.colors.mapNoDataFill ?? theme.colors.neutral[100]),
        ...Array.from({ length: 32 }, (_, index) => expectedRampColor(index / 31)),
        ...[0.04, 0.16, 0.36, 0.64].map(expectedRampColor),
      ]),
    );
  });

  it('uses the main log ramp for inset features and counts each region once', () => {
    const spec = colorRegions({ type: 'log', domainMin: 1 }, [0.5, 10, 1000]);
    const layout = compileGeoMap(
      {
        ...spec,
        colorKey: { distribution: true, activeValue: true },
        geo: {
          ...spec.geo,
          insets: [
            {
              id: 'inset',
              label: 'Germany',
              featureIds: ['DE'],
              placement: 'bottom-right',
              width: 180,
            },
          ],
        },
      },
      MAP_OPTIONS,
    );
    expect(
      layout.views?.map(({ viewId, features }) => [
        viewId,
        features.map(({ id, fill }) => [id, rgbColor(fill)]),
      ]),
    ).toEqual([
      [
        'root',
        [
          ['FR', expectedRampColor(0)],
          ['PL', expectedRampColor(1)],
        ],
      ],
      ['inset', [['DE', expectedRampColor(1 / 3)]]],
    ]);
    const key = layout.colorKeys?.features;
    if (!key?.bar) throw new Error('Expected an active feature key');
    expect(key.classes.map(({ count }) => count)).toEqual(
      Array.from({ length: 24 }, (_, index) => ([0, 8, 23].includes(index) ? 1 : 0)),
    );
    expect(key.activeLabels?.['number:0.5']?.join(' ')).toBe('A: 0.50 · outside displayed range');
    expect(geoColorKeyPosition(key, 0.5)).toEqual({ x: key.bar.x, missing: false, outside: true });
  });
});

describe.each(['features', 'points'])('additional scale validation on %s', (layer) => {
  it.each([
    {
      name: 'a nonnumeric exponent',
      scale: { type: 'pow', exponent: '2' },
      suffix: '/exponent',
      code: 'INVALID_TYPE',
    },
    {
      name: 'a color range that is a string',
      scale: { type: 'linear', range: '#dddddd' },
      suffix: '/range',
      code: 'INVALID_TYPE',
    },
    {
      name: 'a color range with a number',
      scale: { type: 'linear', range: ['#dddddd', 1] },
      suffix: '/range',
      code: 'INVALID_TYPE',
    },
    {
      name: 'a nonnumeric bound',
      scale: { type: 'linear', domainMax: '50' },
      suffix: '',
      code: 'INVALID_TYPE',
    },
    {
      name: 'reversed continuous domain endpoints',
      scale: { type: 'linear', domain: [50, 1] },
      suffix: '',
      code: 'INVALID_VALUE',
    },
    {
      name: 'a nonpositive maximum for log',
      scale: { type: 'log', domainMax: 0 },
      suffix: '/type',
      code: 'INVALID_VALUE',
    },
  ])('rejects $name', ({ scale, suffix, code }) => {
    const errors: ValidationError[] = [];
    validateGeoMapSpec(colorValidationSpec(layer, scale, 2), errors);
    const path = layer === 'features' ? '/encoding/color' : '/points/color';
    expect(errors.map((error) => [error.path, error.code])).toEqual([
      [`${path}/scale${suffix}`, code],
    ]);
  });
});
