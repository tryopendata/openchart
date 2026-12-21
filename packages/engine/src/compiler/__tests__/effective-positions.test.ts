import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart, validateSpec } from '../../index';

const data = [1, 2, 3, 6, 8, 11].map((v, i) => ({
  region: i < 2 ? 'East' : 'West',
  v,
  subtitle: String(i),
}));
const frame = { width: 660, height: 420, onWarn: () => {} };
const x = { field: 'v', type: 'quantitative' },
  category = { field: 'region', type: 'nominal' };

it.each([
  'column',
  'row',
  'facet',
])('normalizes and estimates distributions inside each %s', (key) => {
  const encoding = { x, [key]: category };
  const histogram = compileChart(
    { data, mark: { type: 'histogram', normalize: true }, encoding },
    frame,
  );
  expect(
    histogram.facet?.panels.map((p) => [
      p.key,
      p.marks.map((m) => m.type === 'rect' && m.data?.__proportion),
    ]),
  ).toEqual([
    ['East', [0.5, 0.5]],
    ['West', [0.25, 0.25, 0.25, 0.25]],
  ]);
  const density = compileChart({ data, mark: { type: 'density', steps: 10 }, encoding }, frame);
  expect(
    density.facet?.panels.map((p) => [p.key, p.marks.find((m) => m.type === 'area')?.data]),
  ).toEqual(
    ['East', 'West'].map((region) => [
      region,
      Array.from({ length: 10 }, () =>
        expect.objectContaining({ region, density: expect.any(Number) }),
      ),
    ]),
  );
});

it('compares temporal positions after the year transform changes the field type', () => {
  const spec = {
    data: [{ date: '2025-03-01', v: 1 }],
    encoding: { y: x },
    layer: [
      { mark: 'line', encoding: { x: { field: 'date', timeUnit: 'year' } } },
      { mark: 'point', encoding: { x: { field: 'date' } } },
    ],
  };
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({ path: '/layer/1/encoding/x/field' }),
  ]);
});

it.each(['x', 'y'])('rejects incompatible %s band scales before bars disappear', (band) => {
  const encoding = band === 'x' ? { x: category, y: x } : { x, y: category };
  for (const type of ['linear', 'point']) {
    const changed = { ...category, scale: { type } };
    const spec = { mark: 'bar', data, encoding };
    expect(
      validateSpec({ ...spec, encoding: { ...encoding, [band]: changed } }).errors.map(
        (e) => e.path,
      ),
    ).toEqual([`/encoding/${band}/scale/type`]);
    expect(
      validateSpec({
        ...spec,
        overrides: { compact: { encoding: { [band]: { scale: { type } } } } },
      }).errors.map((e) => e.path),
    ).toEqual([`/overrides/compact/encoding/${band}/scale/type`]);
  }
});

it('matches the shared color key when a second point layer reverses its rows', () => {
  const layout = compileChart(
    {
      data,
      encoding: { x, y: x, color: category },
      layer: [{ mark: 'point' }, { mark: 'point', data: [...data].reverse() }],
    },
    frame,
  );
  if (!('entries' in layout.legend)) throw new Error('Expected color entries');
  const colors = new Map(layout.legend.entries.map((e) => [e.label, e.color]));
  expect([...colors.keys()]).toEqual(['East', 'West']);
  expect(layout.marks.map((m) => m.type === 'point' && m.fill)).toEqual(
    [...data, ...[...data].reverse()].map((row) => colors.get(row.region)),
  );
});

it('retains only axis label fields that survive a measure', () => {
  const spec = {
    mark: 'bar',
    data,
    encoding: {
      x: { ...x, aggregate: 'sum' },
      y: { ...category, axis: { labelField: 'subtitle' } },
    },
  };
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({
      path: '/encoding/y/axis/labelField',
      suggestion: expect.stringMatching(/aggregate transform/),
    }),
  ]);
});

it('attributes clipping to the independent maximum instead of the inherited minimum', () => {
  const diagnostics: DesignDiagnostic[] = [];
  const spec = {
    data,
    encoding: { x: category, y: { ...x, scale: { domainMin: 0 } } },
    resolve: { scale: { y: 'independent' } },
    layer: [
      { mark: 'point' },
      { mark: 'point', overrides: { medium: { encoding: { y: { scale: { domainMax: 3 } } } } } },
    ],
  };
  compileChart(spec, { ...frame, onDiagnostic: (d) => diagnostics.push(d) });
  expect(diagnostics.filter((d) => d.code === 'data.outside-domain').map((d) => d.path)).toEqual([
    '/layer/1/overrides/medium/encoding/y/scale',
  ]);
});

it('reads shared rows afresh after a rejected edit and after recovery', () => {
  const rows: { v?: number; region: string }[] = [{ region: 'West', v: 3 }];
  const spec = {
    data: rows,
    encoding: { x: category, y: x },
    layer: [{ mark: 'bar' }, { layer: [{ mark: 'point' }] }],
  };
  expect(validateSpec(spec)).toEqual({ valid: true, spec, errors: [] });
  delete rows[0].v;
  expect(validateSpec(spec)).toMatchObject({
    valid: false,
    spec: null,
    errors: [expect.objectContaining({ path: '/encoding/y/field' })],
  });
  rows[0].v = 8;
  expect(validateSpec(spec)).toEqual({ valid: true, spec, errors: [] });
});
