import atlas from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../compiler/validate';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { buildGeoReaderIndex } from '../reader-index';

const OPTIONS = { width: 600, height: 400 };
const rows = [
  { city: 'Austin', Lat: 30.27, Lon: -97.74, pop: 960, year: 2020 },
  { city: 'Columbus', Lat: 39.96, Lon: -83, pop: 900, year: 2020 },
  { city: 'Austin', Lat: 30.27, Lon: -97.74, pop: 980, year: 2021 },
  { city: 'Columbus', Lat: 39.96, Lon: -83, pop: 910, year: 2021 },
];

function fixedColorMap(color: unknown, extra: Record<string, unknown> = {}) {
  return {
    type: 'map',
    geo: { features: atlas, objectKey: 'states', projection: 'albersUsa' },
    data: [],
    encoding: {},
    points: {
      data: rows.slice(0, 2),
      longitude: { field: 'Lon', type: 'quantitative' },
      latitude: { field: 'Lat', type: 'quantitative' },
      size: { field: 'pop', type: 'quantitative' },
      key: { field: 'city', type: 'nominal' },
      color,
      ...extra,
    },
  };
}

const pointColorErrors = (spec: unknown) =>
  validateSpec(spec).errors.filter((error) => error.path?.startsWith('/points/color'));

describe('points.color: { value } paints every point one color (#195)', () => {
  it('rejects a scalar color at /points/color instead of crashing compile', () => {
    for (const color of ['#c00', 42, true]) {
      expect(pointColorErrors(fixedColorMap(color)).map((e) => e.path)).toEqual(['/points/color']);
      expect(() => compileGeoMap(fixedColorMap(color), OPTIONS)).toThrow(/points\/color/);
    }
  });

  it('validates and fills every point mark with the fixed color, drawing no color key', () => {
    const spec = fixedColorMap({ value: '#cc0000' });
    expect(validateSpec(spec).errors).toEqual([]);
    const layout = compileGeoMap(spec, OPTIONS);
    expect(layout.pointMarks.map((mark) => mark.fill)).toEqual(['#cc0000', '#cc0000']);
    expect(layout.pointContinuousLegend).toBeNull();
    expect(layout.pointCategoricalLegend).toBeNull();
    expect(layout.pointSizeLegend).not.toBeNull();
  });

  it('leaves the fixed color out of tooltips and the reader index', () => {
    const spec = fixedColorMap({ value: '#cc0000' });
    const layout = compileGeoMap(spec, OPTIONS);
    const tooltipLabels = [...layout.tooltipDescriptors.values()].flatMap((tooltip) =>
      tooltip.fields.map((field) => field.label),
    );
    // Only the authored tooltip fields: a constant color says nothing about either point.
    expect(tooltipLabels).toEqual(['city', 'pop', 'city', 'pop']);
    const records = buildGeoReaderIndex(spec as never, layout).records.filter(
      (record) => record.observation.entity.kind === 'point',
    );
    expect(records).toHaveLength(2);
    expect(records.every((record) => record.color === undefined)).toBe(true);
  });

  it.each([
    ['an empty value', { value: '' }, '/points/color/value'],
    ['a blank value', { value: '   ' }, '/points/color/value'],
    ['neither field nor value', { type: 'nominal' }, '/points/color/field'],
  ])('rejects %s', (_, color, path) => {
    expect(pointColorErrors(fixedColorMap(color))).toEqual([
      expect.objectContaining({
        path,
        message: 'Spec error: points.color must have a "field" string or a "value" color',
      }),
    ]);
  });

  it('reports both sides of a mutually exclusive field and value', () => {
    expect(pointColorErrors(fixedColorMap({ field: 'city', value: '#c00' }))).toMatchObject([
      {
        path: '/points/color/value',
        code: 'INVALID_VALUE',
        message: 'Spec error: points.color must have a "field" string or a "value" color',
      },
      {
        path: '/points/color/field',
        code: 'INVALID_VALUE',
        message: 'Unknown field "field" at /points/color',
      },
    ]);
  });

  it('rejects a url() paint as CSS injection', () => {
    expect(pointColorErrors(fixedColorMap({ value: 'url(x)' }))).toEqual([
      expect.objectContaining({ path: '/points/color/value', code: 'INVALID_VALUE' }),
    ]);
  });

  it('compiles a playback map with a fixed point color', () => {
    const spec = fixedColorMap(
      { value: '#cc0000' },
      { data: rows, time: { field: 'year', type: 'quantitative' } },
    );
    expect(validateSpec(spec).errors).toEqual([]);
    const playback = compileGeoMapPlayback(spec, OPTIONS);
    const frame = playback.pointsAt(0.5);
    expect(frame.map(({ key, fill }) => [key, fill])).toEqual([
      ['Austin', '#cc0000'],
      ['Columbus', '#cc0000'],
    ]);
    expect(playback.base.pointContinuousLegend).toBeNull();
  });
});
