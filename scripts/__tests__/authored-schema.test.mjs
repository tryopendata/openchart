/**
 * The published schemas against the authored chart and layer grammar: they must accept the same
 * authoring shortcuts as the compiler, every form the compiler accepts must validate, and every
 * structural mistake must not. Cases pair the schema verdict with the compiler's where the two
 * must agree.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { compileChart, compileLayer, validateSpec } from '@opendata-ai/openchart-engine';
import Ajv from 'ajv';
import chartSchema from '../../packages/core/schema/chart.schema.json' with { type: 'json' };
import sequenceSchema from '../../packages/core/schema/sequence.schema.json' with { type: 'json' };
import tableSchema from '../../packages/core/schema/table.schema.json' with { type: 'json' };
import vizSchema from '../../packages/core/schema/vizspec.schema.json' with { type: 'json' };
import { typeScriptFlags } from '../verification/consumers/consumer-run.mjs';
import inputs from '../verification/inputs.json' with { type: 'json' };

const options = { width: 680, height: 400 };
const quiet = { ...options, onWarn() {} };
const { data, encoding } = inputs.find(row => row.id === 'comparison/bar-basic').spec;
const chart = { mark: 'bar', data, encoding };
const { x, y } = encoding;
// Compiled once: each Ajv compile of the full vizspec schema costs a few hundred milliseconds.
const viz = new Ajv({ strict: false }).compile(vizSchema);
const charts = new Ajv({ strict: false }).compile(chartSchema);

for (const [name, accepts] of [['chart', charts], ['vizspec', viz]]) {
  test(`${name} accepts a values wrapper with the same rendered marks as bare data`, () => {
    const wrapped = { ...chart, data: { values: data } };
    assert.deepEqual(compileChart(wrapped, options).marks, compileChart(chart, options).marks);
    assert.equal(accepts(wrapped), true);
  });

  test(`${name} keeps wrappers closed and standalone fields required`, () => {
    for (const value of [{}, { values: null }, { values: data, valuess: data }, { values: 'data' }]) {
      assert.equal(accepts({ ...chart, data: value }), false, JSON.stringify(value));
    }
    assert.equal(accepts({ mark: 'bar', encoding }), false);
    assert.equal(accepts({ mark: 'bar', data }), false);
    assert.equal(accepts({ ...chart, encoding: { x: 'population', y } }), false);
    assert.equal(accepts({ ...chart, encoding: { x, y, color: { value: '#246' } } }), true);
    assert.equal(accepts({ ...chart, title: { text: 'A', subtitle: 'B' } }), true);
    assert.equal(accepts({ ...chart, title: { text: 'A', subtitel: 'B' } }), false);
    assert.equal(accepts({ ...chart, chrome: { title: 'A', subtitle: 'B' } }), true);
    assert.equal(accepts({ ...chart, chrome: { title: 'A', subtitel: 'B' } }), false);
  });
}

for (const [name, layer] of [
  ['complete inheritance', { data, encoding, layer: [{ mark: 'bar' }] }],
  ['partial inheritance', { data, encoding: { x }, layer: [{ mark: 'bar', encoding: { y } }] }],
  ['nested inheritance', { data, encoding, layer: [{ layer: [{ mark: 'bar' }] }] }],
]) {
  test(`vizspec accepts ${name} while rendering the same bars`, () => {
    const explicit = { layer: [chart] };
    assert.deepEqual(compileLayer(layer, options).marks, compileLayer(explicit, options).marks);
    assert.equal(viz(layer), true);
  });
}

test('layer inheritance keeps child configuration closed and preserves open data columns', () => {
  const layer = leaf => ({ data, encoding, layer: [leaf] });
  for (const leaf of [
    { mark: 'bar', encodng: {} },
    { mark: { type: 'bar', typo: true } },
    { mark: 'bar', encoding: { x: { ...x, axis: { grid: 'maybe' } } } },
    { mark: 'bar', encoding: { y: { ...y, type: 'wrong' } } },
    { mark: 'bar', encoding: { wrong: y } },
    { mark: 'bar', data: null },
  ]) assert.equal(viz(layer(leaf)), false, JSON.stringify(leaf));
  const extra = { ...data[0], 'foo~/bar': 'newsroom', theme: 'publications' };
  assert.equal(viz({ ...chart, data: [extra] }), true);
});

for (const [name, schema, accepts] of [['chart', chartSchema, charts], ['vizspec', vizSchema, viz]]) {
  test(`${name} keeps direct mark encoding references strict outside a layer`, () => {
    const standalone = new Ajv({ strict: false }).compile({
      definitions: schema.definitions,
      $ref: '#/definitions/BarEncoding%3CDataRow%3E',
    });
    assert.equal(standalone({ x, y }), true);
    assert.equal(standalone({ x }), false);
  });

  test(`${name} permits inference from an authored field, but rejects an explicit invalid type`, () => {
    const { type: _xType, ...horizontal } = x;
    const { type: _yType, ...vertical } = y;
    const fromFields = { ...chart, encoding: { x: horizontal, y: vertical } };
    assert.equal(accepts(fromFields), true);
    assert.deepEqual(compileChart(fromFields, { ...options, onWarn() {} }).marks, compileChart(chart, options).marks);
    assert.equal(accepts({ ...chart, encoding: { x: { ...x, type: 'unknown' }, y } }), false);
    assert.equal(accepts({ ...chart, encoding: { x: { ...x, type: 'categorical' }, y } }), false);
  });

  test(`${name} limits fieldless counts to position channels`, () => {
    const count = { aggregate: 'count' };
    assert.equal(accepts({ ...chart, encoding: { x: count, y } }), true);
    assert.equal(accepts({ ...chart, encoding: { x, y: count } }), true);
    for (const key of ['color', 'size', 'detail']) {
      assert.equal(accepts({ ...chart, encoding: { x, y, [key]: count } }), false, key);
    }
  });
}

const rows = [
  { region: 'North', sales: 12, year: 2020, rank: 1 },
  { region: 'South', sales: 30, year: 2021, rank: 2 },
  { region: 'North', sales: 18, year: 2021, rank: 2 },
];
const region = { field: 'region', type: 'nominal' };
const sales = { field: 'sales', type: 'quantitative' };
const year = { field: 'year', type: 'quantitative' };
const bars = { data: rows, encoding: { x: region, y: sales } };

/** Compiles a chart or layer, throwing the compiler's own error. */
function compile(spec) {
  return spec.layer ? compileLayer(spec, quiet) : compileChart(spec, quiet);
}

/** Decodes a local `$ref` to its definition name without the generator's helpers. */
function referencedName(ref) {
  const pointer = decodeURIComponent(ref.replace(/^#\/definitions\//, ''));
  return pointer.replaceAll('~1', '/').replaceAll('~0', '~');
}

function collectRefs(node, refs = []) {
  if (node && typeof node === 'object') {
    if (typeof node.$ref === 'string') refs.push(node.$ref);
    for (const value of Object.values(node)) collectRefs(value, refs);
  }
  return refs;
}

for (const [name, schema] of [
  ['vizspec', vizSchema],
  ['chart', chartSchema],
  ['table', tableSchema],
  ['sequence', sequenceSchema],
]) {
  test(`every ${name} schema reference names an existing definition`, () => {
    const refs = collectRefs(schema);
    assert.ok(refs.length > 0);
    const missing = refs.filter((ref) => !Object.hasOwn(schema.definitions, referencedName(ref)));
    assert.deepEqual(missing, []);
  });
}

test('Ajv resolves a generic definition through its encoded and literal spellings', () => {
  const ajv = new Ajv({ strict: false });
  ajv.addSchema(vizSchema, 'https://schema.test/vizspec.json');
  for (const spelling of ['EncodingChannel%3CDataRow%3E', 'EncodingChannel<DataRow>']) {
    const channel = ajv.compile({
      $ref: `https://schema.test/vizspec.json#/definitions/${spelling}`,
    });
    assert.equal(channel(region), true, spelling);
    assert.equal(channel({ ...region, type: 'categorical' }), false, spelling);
  }
});

test('every frozen corpus input validates, and its charts validate against the chart subset', () => {
  const rejected = inputs.filter(({ spec }) => !viz(spec)).map(({ id }) => id);
  assert.deepEqual(rejected, []);
  const charted = inputs.filter(({ spec }) => 'mark' in spec && spec.type === undefined);
  assert.ok(charted.length > 30);
  assert.deepEqual(
    charted.filter(({ spec }) => !charts(spec)).map(({ id }) => id),
    [],
  );
});

test('one-change corruptions of corpus layers are rejected at their nested position', () => {
  const { spec } = inputs.find(({ id }) => id === 'composition/layer-bars-rule');
  const [first, ...rest] = spec.layer;
  const withLeaf = (leaf) => ({ ...spec, layer: [leaf, ...rest] });
  assert.equal(viz(withLeaf(first)), true);
  assert.equal(viz(withLeaf({ ...first, mark: { ...first.mark, opactiy: 0.5 } })), false);
  assert.equal(viz(withLeaf({ ...first, data: { values: first.data, format: 'json' } })), false);
  assert.equal(viz(withLeaf({ ...first, data: { url: 'https://example.com/rows.json' } })), false);
  assert.equal(
    viz({ ...spec, layer: [{ layer: [{ ...first, encodng: first.encoding }] }] }),
    false,
  );
});

for (const [name, spec] of [
  [
    'a leaf wrapping its own data',
    { layer: [{ mark: 'bar', data: { values: rows }, encoding: bars.encoding }] },
  ],
  [
    'a nested layer wrapping shared data',
    { encoding: bars.encoding, layer: [{ data: { values: rows }, layer: [{ mark: 'bar' }] }] },
  ],
  [
    'a leaf inheriting every channel through two layers',
    { ...bars, layer: [{ layer: [{ layer: [{ mark: 'bar' }] }] }] },
  ],
  [
    'a leaf adding a color its layer does not share',
    { ...bars, layer: [{ mark: 'bar', encoding: { color: region } }] },
  ],
  [
    'shared value, legend, axis, scheme and sort shorthand',
    {
      data: rows,
      encoding: {
        x: { ...region, sort: '-y', axis: null },
        y: sales,
        color: { ...region, legend: null, scale: { scheme: 'tableau10' } },
      },
      layer: [{ mark: 'bar' }, { mark: 'point', encoding: { color: { value: '#246' } } }],
    },
  ],
  [
    'a shared stack order only area leaves read',
    {
      data: rows,
      encoding: {
        x: year,
        y: sales,
        color: region,
        order: { field: 'rank', type: 'quantitative' },
      },
      layer: [{ mark: 'area' }],
    },
  ],
  [
    'a counted field without a type',
    { ...bars, layer: [{ mark: 'bar', encoding: { y: { field: 'sales', aggregate: 'count' } } }] },
  ],
  [
    'a fieldless count in a leaf',
    { data: rows, layer: [{ mark: 'bar', encoding: { x: region, y: { aggregate: 'count' } } }] },
  ],
  [
    'Vega-Lite compatibility fields on a layer and its leaf',
    {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      title: { text: 'Sales', subtitle: 'By region' },
      width: 400,
      height: 300,
      ...bars,
      layer: [{ mark: 'bar', title: 'Leaf', description: 'Bars' }],
    },
  ],
  [
    'a pie leaf with theta and color from its layer',
    { data: rows, encoding: { theta: sales, color: region }, layer: [{ mark: 'arc' }] },
  ],
]) {
  test(`layers accept ${name} and compile it`, () => {
    assert.ok(compile(spec).marks.length > 0);
    assert.equal(viz(spec), true);
  });
}

for (const [name, spec] of [
  [
    'a fieldless count',
    { ...bars, mark: 'bar', encoding: { x: region, y: { aggregate: 'count' } } },
  ],
  [
    'a binned axis and a time unit',
    {
      mark: 'bar',
      data: rows,
      encoding: { x: { ...year, bin: true }, y: { aggregate: 'count', type: 'quantitative' } },
    },
  ],
  [
    'a time unit on a line',
    {
      mark: 'line',
      data: rows,
      encoding: { x: { field: 'year', type: 'temporal', timeUnit: 'year' }, y: sales },
    },
  ],
  [
    'the sort forms',
    {
      mark: 'bar',
      data: rows,
      encoding: {
        x: { ...region, sort: { field: 'sales', op: 'sum', order: 'descending' } },
        y: sales,
        color: { ...region, sort: ['South', 'North'] },
      },
    },
  ],
  [
    'Vega-Lite titles, description and $schema',
    {
      ...bars,
      mark: 'bar',
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      title: 'Sales',
      subtitle: 'By region',
      description: 'Bars',
    },
  ],
  [
    'a color channel legend config',
    {
      ...bars,
      mark: 'bar',
      encoding: { ...bars.encoding, color: { ...region, legend: { position: 'top' } } },
    },
  ],
]) {
  test(`charts accept ${name} in both schemas and compile it`, () => {
    assert.ok(compile(spec).marks.length > 0);
    assert.equal(viz(spec), true);
    assert.equal(charts(spec), true);
  });
}

test('a leaf may omit channels its layer supplies, but a standalone chart may not', () => {
  const partial = { mark: 'bar', data: rows, encoding: { x: region } };
  assert.equal(viz({ encoding: { y: sales }, layer: [partial] }), true);
  assert.equal(viz(partial), false);
  assert.equal(charts(partial), false);
  assert.equal(charts({ mark: 'arc', data: rows, encoding: { theta: sales } }), false);
  assert.throws(() => compile(partial), /requires encoding\.y/);
});

test('leaves keep the mark options and enums of their own mark', () => {
  const layered = (mark) => viz({ ...bars, layer: [{ mark }] });
  assert.equal(layered({ type: 'line', interpolate: 'monotone' }), true);
  assert.equal(layered({ type: 'line', interpolate: 'wiggly' }), false);
  assert.equal(layered({ type: 'bar', interpolate: 'monotone' }), false);
  assert.equal(layered({ type: 'bar', orient: 'horizontal' }), true);
  assert.equal(layered({ type: 'bar', orient: 'diagonal' }), false);
  assert.equal(layered({ type: 'line', cornerRadius: 4 }), false);
});

test('leaves reject channels their mark does not have, as the compiler does', () => {
  const time = { field: 'year', type: 'ordinal' };
  const order = { field: 'rank', type: 'quantitative' };
  const lineWithTime = { ...bars, layer: [{ mark: 'line', encoding: { time } }] };
  const barWithOrder = { ...bars, layer: [{ mark: 'bar', encoding: { order } }] };
  assert.equal(viz({ ...bars, layer: [{ mark: 'bar', encoding: { time } }] }), true);
  for (const spec of [lineWithTime, barWithOrder]) {
    assert.throws(() => compile(spec), /not supported on line marks|applies to area/);
    assert.equal(viz(spec), false);
  }
});

for (const [name, spec] of [
  [
    'a misspelled axis option three layers deep',
    {
      ...bars,
      layer: [
        {
          layer: [
            { layer: [{ mark: 'bar', encoding: { x: { ...region, axis: { titel: 'Region' } } } }] },
          ],
        },
      ],
    },
  ],
  [
    'a misspelled shared channel',
    {
      data: rows,
      encoding: { x: region, colour: region },
      layer: [{ mark: 'bar', encoding: { y: sales } }],
    },
  ],
  ['a leaf without a mark', { ...bars, layer: [{ encoding: bars.encoding }] }],
  ['a null leaf encoding', { ...bars, layer: [{ mark: 'bar', encoding: null }] }],
  [
    'a wrapper beside bare rows',
    { data: { values: rows, rows }, layer: [{ mark: 'bar', encoding: bars.encoding }] },
  ],
  [
    'a counted field with an invalid type',
    { ...bars, layer: [{ mark: 'bar', encoding: { y: { field: 'sales', aggregate: 'count', type: 'unknown' } } }] },
  ],
  ['a fieldless sum', { ...bars, layer: [{ mark: 'bar', encoding: { y: { aggregate: 'sum' } } }] }],
  [
    'a misspelled series style',
    { ...bars, layer: [{ mark: 'line', seriesStyles: { North: { strokeWidht: 2 } } }] },
  ],
  [
    'a field metadata value of the wrong type',
    { ...bars, layer: [{ mark: 'bar', fields: { sales: { unit: 5 } } }] },
  ],
]) {
  test(`layers reject ${name}`, () => {
    assert.equal(viz(spec), false);
  });
}

test('string channels receive an authored pointer before shorthand expansion', () => {
  const standalone = { mark: 'bar', data: rows, encoding: { x: 'region', y: sales } };
  const leaf = {
    data: rows,
    encoding: { y: sales },
    layer: [{ mark: 'bar', encoding: { x: 'region' } }],
  };
  const shared = { data: rows, encoding: { x: 'region', y: sales }, layer: [{ mark: 'bar' }] };
  for (const spec of [standalone, leaf, shared]) {
    const path = spec === leaf ? '/layer/0/encoding/x' : '/encoding/x';
    assert.throws(() => compile(spec), error => !(error instanceof TypeError) && error.message.includes(path));
    assert.equal(viz(spec), false);
  }
  assert.equal(charts(standalone), false);
});

test('open dictionaries and data rows stay open inside layers and wrappers', () => {
  const optionNamedRows = rows.map((row) => ({
    ...row,
    mark: 'bar',
    layer: [],
    values: null,
    url: 'x',
  }));
  const spec = {
    data: { values: optionNamedRows },
    encoding: bars.encoding,
    layer: [
      {
        mark: 'bar',
        fields: { 'sales~/total': { unit: 'USD' } },
        seriesStyles: { 'North/East': { strokeWidth: 2 } },
      },
    ],
  };
  assert.ok(compile(spec).marks.length > 0);
  assert.equal(viz(spec), true);
});

test('graph animations reject the obsolete stagger object and keep boolean toggles', () => {
  const { spec } = inputs.find(({ id }) => id === 'flow/graph-basic');
  const staggered = { ...spec, animation: { enter: { stagger: { delay: 20, order: 'index' } } } };
  assert.equal(viz(staggered), false);
  for (const stagger of [true, false]) {
    assert.equal(viz({ ...spec, animation: { enter: { stagger } } }), true);
  }
  assert.equal(viz({ ...spec, animation: { enter: { stagger: 'later' } } }), false);
});

test('the graph schema offers only the force layout supported by both renderers', () => {
  const { spec } = inputs.find(({ id }) => id === 'flow/graph-basic');
  for (const dimensions of [2, 3]) {
    const graph = { ...spec, dimensions };
    assert.equal(viz({ ...graph, layout: { type: 'force' } }), true);
    for (const type of ['radial', 'hierarchical']) {
      assert.equal(viz({ ...graph, layout: { type } }), false, type);
    }
  }
});

test('playback belongs to a standalone bar chart, including when time is inherited', () => {
  const encoding = { x: region, y: sales, time: { field: 'year', type: 'ordinal' } };
  const chart = { data: rows, mark: 'bar', encoding };
  assert.equal(viz(chart), true);
  assert.deepEqual(validateSpec(chart).errors, []);
  for (const [path, spec] of [
    ['/encoding/time', { data: rows, encoding, layer: [{ mark: 'bar' }] }],
    ['/layer/0/encoding/time', { data: rows, layer: [{ mark: 'bar', encoding }] }],
  ]) {
    // The channel is well formed. The semantic pass checks the composition.
    assert.equal(viz(spec), true);
    const error = {
      path, code: 'ENCODING_MISMATCH',
      message: 'Spec error: encoding.time is not supported inside a layer',
      suggestion: 'Move the time chart out of the layer, or remove encoding.time.',
    };
    assert.deepEqual(validateSpec(spec).errors, [error]);
    assert.throws(() => compile(spec), { message: `Invalid spec:\n${path}: ${error.message}` });
  }
});

test('authored inputs match published declarations, grammar, validation and drawn observations', () => {
  // Run the same typed literals on Node releases where .mts needs a flag.
  const fixture = new URL('../verification/consumers/fixtures/authored-inputs.mts', import.meta.url);
  const { charts: authoredCharts, layers, malformed, semantic } = JSON.parse(execFileSync(
    process.execPath,
    [...typeScriptFlags, '--input-type=module', '-e',
      'process.stdout.write(JSON.stringify(await import(process.argv[1])))', fixture.href],
    { encoding: 'utf8' },
  ));
  const observations = [...authoredCharts, ...layers].map(spec => {
    assert.equal(viz(spec), true, JSON.stringify(viz.errors));
    if ('mark' in spec) assert.equal(charts(spec), true, JSON.stringify(charts.errors));
    const result = validateSpec(spec);
    assert.deepEqual(result, { valid: true, spec, errors: [] });
    return compileChart(result.spec, quiet).marks.map(mark => mark.aria.label);
  });
  const points = ['Data point: region=East, v=6', 'Data point: region=West, v=2', 'Data point: region=West, v=3'];
  assert.deepEqual(observations, [
    ['East: 6', 'West: 2', 'West: 3'],
    ['East: 1', 'West: 2'],
    ['East: 6', 'West: 5'],
    points,
    ['Data point: region=East, twice=12', 'Data point: region=West, twice=4', 'Data point: region=West, twice=6'],
    ['Area with 20 data points', 'Line with 20 data points'],
    points,
    ['East: 1', 'West: 2'],
  ]);
  for (const spec of malformed) {
    assert.equal(viz(spec), false, JSON.stringify(spec));
    assert.equal(validateSpec(spec).valid, false, JSON.stringify(spec));
    assert.throws(() => compileChart(spec, quiet), /Invalid spec/);
  }
  for (const spec of semantic) {
    assert.equal(viz(spec), true);
    assert.deepEqual(validateSpec(spec).errors.map(e => e.path), ['/encoding/y/field']);
    assert.throws(() => compileChart(spec, quiet), /\/encoding\/y\/field/);
  }
});
