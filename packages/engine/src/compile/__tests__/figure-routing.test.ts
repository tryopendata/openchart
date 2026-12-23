import type { LayerInput } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import {
  compile,
  compileChart,
  compileLayer,
  recommendCompositions,
  validateSpec,
} from '../../index';

const data = [
  { x: 'A', y: 2 },
  { x: 'B', y: 4 },
  { x: 'C', y: 8 },
];
const encoding = { x: { field: 'x', type: 'ordinal' }, y: { field: 'y', type: 'quantitative' } };
const figure = { data, encoding, layer: [{ mark: 'line' }, { layer: [{ mark: 'point' }] }] };
it('renders every layer with or without diagnostics', () => {
  const options = { width: 640, height: 400 };
  const layout = compileChart(figure, options);
  expect(layout.marks.map((m) => m.type)).toEqual(['line', 'point', 'point', 'point']);
  expect(compileChart(figure, { ...options, onDiagnostic: () => {} })).toEqual(layout);
});
it('warns about first-leaf inspection', () => {
  expect(compile(figure).warnings).toEqual([expect.stringContaining('compileChart')]);
});
it('names the author of a facet that would lose the overlay', () => {
  const column = { field: 'x', type: 'ordinal' };
  const spec = { ...figure, layer: [{ mark: 'line', encoding: { column } }, { mark: 'point' }] };
  expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(['/layer/0/encoding/column']);
});
it.each([{ x: 2, y: 4 }, {}])('requires a single axis for a reference line %j', (axes) => {
  const annotation = { type: 'refline', ...axes };
  const spec = { mark: 'bar', data, encoding, annotations: [annotation] };
  expect(validateSpec(spec).errors).toEqual([
    expect.objectContaining({
      path: '/annotations/0',
      suggestion: expect.stringContaining('exactly one'),
    }),
  ]);
  expect(validateSpec({ ...spec, annotations: [{ type: 'refline', y: 0 }] }).errors).toEqual([]);
});
it.each([
  [{ mark: { type: 'bar', color: 'red' } }, '/mark/color', 'encoding.color'],
  [{ legend: { orient: 'right' } }, '/legend/orient', 'legend.position'],
  [{ transform: [{ filter: 'datum.y > 0' }] }, '/transform/0/filter', 'predicate'],
  [{ mark: 'rule', encoding: { y: { datum: 0 } } }, '/encoding/y', 'refline'],
] as const)('suggests an authored repair for %j', (change, path, repair) => {
  const errors = validateSpec({ mark: 'bar', data, encoding, ...change }).errors;
  expect(errors).toContainEqual(
    expect.objectContaining({ path, suggestion: expect.stringContaining(repair) }),
  );
});

it('leaves an inherited order intact when an earlier sibling does not draw areas', () => {
  const source = {
    ...figure,
    encoding: { ...encoding, order: { field: 'y', type: 'quantitative' } },
    layer: [{ mark: 'line' }, { mark: 'area' }],
  };
  const before = structuredClone(source);
  compileChart(source, { width: 600, height: 400 });
  expect(source).toEqual(before);
});

const view = { width: 360, height: 350 };
it('reports malformed later rows before checking inherited fields', () => {
  const rows = [{ x: 1, y: 2 }, null];
  for (const channel of ['quantitative', 'temporal']) {
    const spec = {
      data: rows,
      encoding: { x: { field: 'x', type: channel }, y: { field: 'y', type: 'quantitative' } },
      layer: [{ mark: 'point' }],
    };
    expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(['/data/1']);
  }
});
it('declines epoch numbers that the temporal scale cannot display', () => {
  const rows = [
    { t: 1735689600000, v: 1 },
    { t: 1735776000000, v: 2 },
  ];
  expect(recommendCompositions(rows, 'change', { time: 't', measure: 'v' })).toEqual({
    recommendations: [],
    missingRoles: ['valid date'],
    explanation: 'Correct missing or invalid dates before connecting observations.',
  });
});
it('locates the author of a constant position on an inherited rule', () => {
  const spec = {
    data: [{ v: 1 }],
    encoding: { y: { datum: 0 } },
    layer: [{ layer: [{ mark: 'rule' }] }],
  };
  expect(validateSpec(spec).errors).toContainEqual(
    expect.objectContaining({
      path: '/encoding/y',
      suggestion: expect.stringContaining('refline'),
    }),
  );
});
const compilers = [compileChart, compileLayer];
const column = { labels: { placement: 'column' } };
it.each([
  [column, '/labels/placement'],
  [{ overrides: { compact: column } }, '/overrides/compact/labels/placement'],
] as const)('preserves the author after preparing a filtered leaf %j', (patch, path) => {
  const leaf = {
    mark: 'bar',
    encoding: { x: encoding.y, y: encoding.x },
    transform: [{ filter: { field: 'y', gt: 0 } }],
    ...patch,
  };
  const spec = { data: [...data, data[0]], layer: [{ layer: [leaf] }] };
  for (const compile of compilers) {
    expect(() => compile(spec as LayerInput, view)).toThrow(
      expect.objectContaining({
        errors: [expect.objectContaining({ path: `/layer/0/layer/0${path}` })],
      }),
    );
  }
});
it.each([
  'facet',
  'row',
  'column',
])('checks nested %s panels without dropping overlays', (channel) => {
  const leaf = { mark: 'point', encoding: { [channel]: { field: 'x', type: 'nominal' } } };
  const spec = { data, encoding, layer: [{ layer: [leaf] }] };
  const invalid = { ...spec, layer: [...spec.layer, { mark: 'line' }] };
  for (const compile of compilers) {
    expect(
      compile(spec as LayerInput, view).facet?.panels.map((panel) =>
        panel.marks.map((m) => m.data),
      ),
    ).toEqual(data.map((row) => [row]));
    expect(() => compile(invalid as LayerInput, view)).toThrow(
      `/layer/0/layer/0/encoding/${channel}`,
    );
  }
});
it.each([
  false,
  true,
])('validates nested reference lines and zero at the source (override %s)', (override) => {
  for (const axis of [{ x: 0 }, { y: 0 }, {}, { x: 0, y: 0 }]) {
    const block = { annotations: [{ type: 'refline', ...axis }] };
    const leaf = { mark: 'point', ...(override ? { overrides: { compact: block } } : block) };
    const spec = {
      data: [
        { x: -2, y: -3 },
        { x: 2, y: 3 },
      ],
      encoding: { x: { field: 'x', type: 'quantitative' }, y: encoding.y },
      layer: [{ layer: [leaf] }],
    };
    const valid = Object.keys(axis).length === 1;
    const path = `/layer/0/layer/0${override ? '/overrides/compact' : ''}/annotations/0`;
    expect(validateSpec(spec).errors.map((e) => e.path)).toEqual(valid ? [] : [path]);
    for (const compile of compilers) {
      if (valid)
        expect(compile(spec as LayerInput, view).annotations.map((a) => a.type)).toEqual([
          'refline',
        ]);
      else expect(() => compile(spec as LayerInput, view)).toThrow(path);
    }
  }
});
