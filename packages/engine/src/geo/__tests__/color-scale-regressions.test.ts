import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { geoColorKeyPosition } from '../color-key';
import { compileGeoMap } from '../compile-geo-map';
import {
  colorRegions,
  colorValidationSpec,
  expectedRampColor,
  MAP_OPTIONS,
  pointRegions,
  rgbColor,
} from './fixtures/color-regions';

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
