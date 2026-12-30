/**
 * The chart preparation boundary validates chart and layer specs on its own
 * path, without the generic validateSpec dispatch. These tests hold it to the
 * same errors, pointers and warnings as that dispatch, and to the right
 * compiler suggestion for every typed family.
 */
import { MARK_TYPES } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compile } from '../../compiler/index';
import { invalidSpecError } from '../../compiler/validation/collect';
import { compileChart, validateSpec } from '../../index';
import { prepareChartSpec } from '../prepare';

const size = { width: 600, height: 400 };
const data = [
  { month: 'Jan', sales: 10, region: 'North' },
  { month: 'Feb', sales: 12, region: 'South' },
];
const encoding = {
  x: { field: 'month', type: 'nominal' },
  y: { field: 'sales', type: 'quantitative' },
};
const COLUMNS = 'Available columns: month, sales, region';

function preparedError(spec: unknown): string[] {
  try {
    prepareChartSpec(spec, { ...size, onWarn: () => {} });
  } catch (error) {
    if (error instanceof Error) return error.message.split('\n');
    throw error;
  }
  throw new Error('Expected prepareChartSpec to reject the fixture');
}

describe('chart preparation rejects other typed families', () => {
  const typed: [string, Record<string, unknown>, string][] = [
    ['table', { type: 'table', data, columns: [{ key: 'month' }] }, 'compileTable'],
    ['graph', { type: 'graph', nodes: [{ id: 'a' }], edges: [] }, 'compileGraph'],
    [
      'sankey',
      {
        type: 'sankey',
        data: [{ from: 'A', to: 'B', amount: 1 }],
        encoding: {
          source: { field: 'from', type: 'nominal' },
          target: { field: 'to', type: 'nominal' },
          value: { field: 'amount', type: 'quantitative' },
        },
      },
      'compileSankey',
    ],
    ['tilemap', { type: 'tilemap', data: { CA: 5.4 } }, 'compileTileMap'],
    ['map', { type: 'map', data: [] }, 'compileGeoMap'],
    [
      'barlist',
      {
        type: 'barlist',
        data: [{ label: 'Alpha', count: 1 }],
        encoding: {
          label: { field: 'label', type: 'nominal' },
          value: { field: 'count', type: 'quantitative' },
        },
      },
      'compileBarList',
    ],
    ['race', { type: 'race', mark: 'bar', data, encoding: {} }, 'prepareRace and layoutRace'],
  ];

  for (const [type, spec, compiler] of typed) {
    it(`points a ${type} spec at ${compiler}, before validating it as any family`, () => {
      const expected = `compileChart received a ${type} spec. Use ${compiler} instead.`;
      expect(preparedError(spec)).toEqual([expected]);
      // An invalid spec of that family still gets the suggestion, not its own errors.
      expect(preparedError({ ...spec, data: 'not rows' })).toEqual([expected]);
    });
  }

  it('suggests compileTable before table sugar can report a removed field', () => {
    const table = { type: 'table', data, columns: [{ key: 'month' }], compact: true };
    expect(preparedError(table)).toEqual([
      'compileChart received a table spec. Use compileTable instead.',
    ]);
  });

  it('points a barlist passed to the public compileChart at compileBarList', () => {
    const [, barlist] = typed.find(([type]) => type === 'barlist')!;
    expect(() => compileChart(barlist, size)).toThrow(
      new Error('compileChart received a barlist spec. Use compileBarList instead.'),
    );
  });

  it('rejects an explicit chart type, which charts never declare, and compiles without it', () => {
    const typed = { type: 'chart', mark: 'bar', data, encoding };
    const line = '/type: Unknown field "type" at the top level';
    expect(preparedError(typed)).toEqual(['Invalid spec:', line]);
    expect(invalidSpecError(validateSpec(typed).errors).message).toBe(`Invalid spec:\n${line}`);
    // The v10 migration drops the key; what remains is an ordinary bar chart.
    const { type: _dropped, ...migrated } = typed;
    expect(prepareChartSpec(migrated, size).chartSpec.markType).toBe('bar');
  });
});

describe('chart preparation reports the same errors as validateSpec', () => {
  const invalid: [string, Record<string, unknown> | null, string[]][] = [
    ['a non-object spec', null, ['Spec error: spec must be a non-null object']],
    [
      'a spec with no family',
      { data },
      [
        `/mark: Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race`,
      ],
    ],
    [
      'an unsupported composition',
      { hconcat: [] },
      ['/hconcat: Spec error: "hconcat" composition is not supported'],
    ],
    [
      'an unknown mark, which replaces every other shape error',
      { mark: 'nope', data, encoding, chrome: { title: 7 } },
      [
        `/mark: Spec error: "nope" is not a valid mark type. Valid mark types: ${[...MARK_TYPES].join(', ')}`,
      ],
    ],
    [
      'common, body and animation errors, in that order',
      {
        mark: 'bar',
        data,
        encoding: { ...encoding, x: { field: 'missing', type: 'nominal' } },
        chrome: { title: 7 },
        animation: { enter: { duration: -1 } },
      },
      [
        '/chrome/title: title must be text or an object with a string text property.',
        `/encoding/x/field: Spec error: encoding.x.field "missing" does not exist in data. ${COLUMNS}`,
        '/animation/enter/duration: Animation duration must be finite and nonnegative.',
      ],
    ],
    [
      'a mark option the mark does not support',
      { mark: { type: 'bar', innerRadius: 5 }, data, encoding },
      ['/mark/innerRadius: Option "innerRadius" is not supported by mark "bar".'],
    ],
    [
      'layer leaves, with inherited values pointing at the parent',
      {
        data,
        encoding,
        layer: [
          { mark: 'bar' },
          { mark: 'bar', encoding: { y: { field: 'nope', type: 'quantitative' } } },
          { mark: 'bogus' },
        ],
      },
      [
        `/layer/1/encoding/y/field: Spec error: encoding.y.field "nope" does not exist in data. ${COLUMNS}`,
        '/layer/2/mark: Spec error: layer[2].mark "bogus" is not a valid mark type',
      ],
    ],
    [
      'an inherited layer encoding error',
      {
        data,
        encoding: { ...encoding, x: { field: 'gone', type: 'nominal' } },
        layer: [{ mark: 'bar' }],
      },
      [`/encoding/x/field: Spec error: encoding.x.field "gone" does not exist in data. ${COLUMNS}`],
    ],
  ];

  for (const [name, spec, lines] of invalid) {
    it(`rejects ${name}`, () => {
      expect(preparedError(spec)).toEqual(['Invalid spec:', ...lines]);
      // The public dispatch reports exactly the same errors for the same input.
      expect(invalidSpecError(validateSpec(spec).errors).message).toBe(
        ['Invalid spec:', ...lines].join('\n'),
      );
    });
  }
});

describe('chart preparation keeps normalization', () => {
  it('emits sugar and normalization warnings together, once each', () => {
    const warnings: string[] = [];
    prepareChartSpec(
      {
        mark: 'bar',
        data,
        encoding: {
          ...encoding,
          color: { field: 'region', type: 'nominal', highlight: ['East'] },
        },
        annotations: [
          { id: 'jan', type: 'text', x: 'Jan', y: 10, text: 'January' },
          { type: 'text', x: 'Feb', y: 12, text: 'February' },
        ],
      },
      { ...size, onWarn: (message) => warnings.push(message) },
    );
    expect(warnings).toEqual([
      '[openchart] Missing or duplicate annotation IDs use revision-local source indices; provide unique IDs for durable identity.',
      '[openchart] encoding.color.highlight value "East" does not match any value in the "region" data column',
    ]);
  });

  it('normalizes the first layer leaf with the data and encoding it inherits', () => {
    const layer = {
      data,
      encoding,
      layer: [{ mark: 'bar', encoding: { color: { field: 'region', type: 'nominal' } } }],
    };
    const { chartSpec } = prepareChartSpec(layer, size);
    expect(chartSpec.data).toEqual(data);
    expect(chartSpec.encoding).toEqual({
      ...encoding,
      color: { field: 'region', type: 'nominal' },
    });
    // The generic compile path reads layers the same way; preparation then
    // records which fields the author set explicitly and the rows labels take decimals from.
    expect({
      ...compile(layer).spec,
      userExplicit: chartSpec.userExplicit,
      formatData: data,
    }).toEqual(chartSpec);
  });
});
