import { describe, expect, it } from 'vitest';
import type { ValidationError } from '../../compiler/types';
import { validateGeoMapSpec } from '../../compiler/validation/geo-map';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { colorValidationSpec, MAP_OPTIONS, RAMP_COLORS } from './fixtures/color-regions';
import { mapCompileErrors } from './fixtures/rejection';

function compileLayout(spec: unknown, dev = false) {
  const { measureText: _measureText, ...layout } = compileGeoMap(spec, { ...MAP_OPTIONS, dev });
  return layout;
}

describe.each([
  { layer: 'features', field: 'rate', classing: 'quantize' },
  { layer: 'points', field: 'volume', classing: 'quantile' },
])('map color on $layer', ({ layer, field, classing }) => {
  function colorSpec(scale: Record<string, unknown>) {
    return colorValidationSpec(layer, { range: RAMP_COLORS, ...scale }, 0);
  }

  function timedSpec(scale: Record<string, unknown>) {
    const spec = colorSpec(scale);
    return {
      ...spec,
      data: spec.data.map((row) => ({ ...row, year: 2020 })),
      encoding: { ...spec.encoding, time: { field: 'year', type: 'quantitative' } },
    };
  }

  it.each([
    'band',
    'ordinal',
    'time',
    'symlog',
    'point',
    'utc',
  ])('uses default classing when the scale type is %s', (type) => {
    const spec = colorSpec({ type });
    const errors: ValidationError[] = [];
    validateGeoMapSpec(spec, errors);
    expect(errors).toEqual([]);
    const { warnings, ...layout } = compileLayout(spec);
    const { warnings: defaultWarnings, ...defaultLayout } = compileLayout(colorSpec({}));
    expect(layout).toEqual(defaultLayout);
    expect(warnings).toEqual([
      ...defaultWarnings,
      {
        code: 'SCALE_TYPE_IGNORED',
        message: `Map color for "${field}" ignores scale type "${type}" and uses "${classing}".`,
        context: { field, type, classing },
      },
    ]);
  });

  it.each([
    ['linaer', 'Invalid value "linaer" at {path}/type'],
    [7, 'Expected string at {path}/type, got 7'],
    [null, 'Expected string at {path}/type, got null'],
  ])('rejects the unrecognized scale type %j at its authored path', (type, message) => {
    const spec = colorSpec({ type });
    const errors: ValidationError[] = [];
    validateGeoMapSpec(spec, errors);
    // The map validator has no rule for it; the published grammar rejects it.
    expect(errors).toEqual([]);
    const path = layer === 'features' ? '/encoding/color/scale' : '/points/color/scale';
    expect(mapCompileErrors(spec, MAP_OPTIONS)).toEqual([message.replace('{path}', path)]);
  });

  it('warns once for band in a playback compile', () => {
    const playback = compileGeoMapPlayback(timedSpec({ type: 'band' }), MAP_OPTIONS);
    const defaultPlayback = compileGeoMapPlayback(timedSpec({}), MAP_OPTIONS);
    expect(playback.fillsAt(0)).toEqual(defaultPlayback.fillsAt(0));
    expect(playback.pointsAt(0)).toEqual(defaultPlayback.pointsAt(0));
    expect(playback.warnings).toEqual([
      ...defaultPlayback.warnings,
      `Map color for "${field}" ignores scale type "band" and uses "${classing}".`,
    ]);
  });

  it('keeps ramp end colors and warns once about clamp false in dev mode', () => {
    const scale = { type: 'linear', domain: [2, 18] };
    const spec = colorSpec({ ...scale, clamp: false });
    const production = compileLayout(spec);
    expect(production).toEqual(compileLayout(colorSpec(scale)));
    const { warnings, ...layout } = compileLayout(spec, true);
    const { warnings: defaultWarnings, ...defaultLayout } = compileLayout(colorSpec(scale), true);
    expect(layout).toEqual(defaultLayout);
    const marks = layer === 'features' ? layout.features : layout.pointMarks;
    expect(marks.map(({ fill }) => fill)).toEqual(RAMP_COLORS);
    expect(warnings).toEqual([
      ...defaultWarnings,
      {
        code: 'SCALE_CLAMP_IGNORED',
        message: `Map color for "${field}" in ${layer === 'features' ? 'encoding.color' : 'points.color'} ignores scale.clamp.`,
        context: { field },
      },
    ]);
  });

  it('warns once for clamp false in a dev playback compile', () => {
    const scale = { type: 'linear', domain: [2, 18] };
    const options = { ...MAP_OPTIONS, dev: true };
    const playback = compileGeoMapPlayback(timedSpec({ ...scale, clamp: false }), options);
    const defaultPlayback = compileGeoMapPlayback(timedSpec(scale), options);
    expect(playback.fillsAt(0)).toEqual(defaultPlayback.fillsAt(0));
    expect(playback.pointsAt(0)).toEqual(defaultPlayback.pointsAt(0));
    expect(playback.warnings).toEqual([
      ...defaultPlayback.warnings,
      `Map color for "${field}" in ${layer === 'features' ? 'encoding.color' : 'points.color'} ignores scale.clamp.`,
    ]);
  });
});
