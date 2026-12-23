/** Run the complete cookbook fences through the published schema and family compilers. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import schema from '@opendata-ai/openchart-core/schema' with { type: 'json' };
import {
  compileChart,
  compileChartPlayback,
  compileGraph,
  compileTable,
  validateSpec,
} from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import Ajv from 'ajv';

const cookbook = readFileSync(new URL('../../docs/agent-patterns.md', import.meta.url), 'utf8');
const recipes = Array.from(cookbook.matchAll(/^```json[^\n]*\n([\s\S]*?)\n```/gm), (m) =>
  JSON.parse(m[1]),
);
const matches = new Ajv({ strict: false }).compile(schema);
const size = { width: 660, height: 420 };

function lineSeries(field, names) {
  return ({ marks }, { data }) => {
    assert.deepEqual(
      marks.map((m) => [m.type, m.key, m.points.map((p) => p.row)]),
      names.map((name) => ['line', name, data.filter((row) => row[field] === name)]),
    );
  };
}

function observations(type, fields) {
  return ({ marks, a11y }, { data }) => {
    const types = marks.map((m) => m.type);
    const rows = data.map((row) => fields.map((f) => row[f]));
    assert.deepEqual(
      types,
      data.map(() => type),
    );
    assert.deepEqual(a11y.dataTableFallback, [fields, ...rows]);
  };
}

function stacked(fields, category, horizontal) {
  return (layout, spec) => {
    observations('rect', fields)(layout, spec);
    const groups = Map.groupBy(layout.marks, mark => mark.data[category]);
    for (const segments of groups.values()) {
      const ordered = segments.toSorted((a, b) => horizontal ? a.x - b.x : a.y - b.y);
      for (let i = 1; i < ordered.length; i++) {
        const previous = ordered[i - 1];
        const current = ordered[i];
        const [band, thickness, start, length] = horizontal
          ? ['y', 'height', 'x', 'width']
          : ['x', 'width', 'y', 'height'];
        assert.equal(current[band], previous[band]);
        assert.equal(current[thickness], previous[thickness]);
        assert.ok(Math.abs(current[start] - previous[start] - previous[length]) < 1e-6);
      }
    }
  };
}

function annotatedLine(expectedNotes) {
  return ({ marks, annotations }, { data }) => {
    const paths = marks.map((mark) => mark.points.map((point) => point.row));
    const notes = annotations.map((note) => note.type);
    assert.deepEqual(paths, [data]);
    assert.deepEqual(notes, expectedNotes);
  };
}

function inflation(layout, spec) {
  annotatedLine(['text', 'refline', 'range'])(layout, spec);
  const aboveFour = spec.data.filter((row) => row.rate > 4).map((row) => row.rate);
  assert.deepEqual(aboveFour, [4.2, 5.4, 6.2, 7.5, 8.3, 8.5, 7.7, 6.4, 4.9]);
}

function donut(layout, spec) {
  observations('arc', ['share', 'browser'])(layout, spec);
  const shares = layout.marks.map((m) => [m.data.browser, m.data.share]);
  assert.deepEqual(Object.fromEntries(shares), {
    Chrome: 64.7,
    Safari: 18.6,
    Other: 8.4,
    Edge: 5.2,
    Firefox: 3.1,
  });
}

function bubbles(layout, spec) {
  observations('point', ['gdpPerCapita', 'lifeExpectancy', 'population'])(layout, spec);
  const wealthy = layout.marks.filter((m) => m.data.gdpPerCapita > 45000);
  assert.deepEqual(
    wealthy.map((m) => m.data.country),
    ['United States', 'Japan', 'Germany', 'United Kingdom', 'France', 'South Korea', 'Canada'],
  );
  assert.ok(wealthy.every((m) => m.data.lifeExpectancy > 79));
}

function quarters({ marks }) {
  const sales = marks.map((m) => m.data.sales);
  assert.deepEqual(sales, [4.2, 5, 5.1, 6.2, 4.8, 5.9, 6.3, 7.8]);
  for (let i = 0; i < marks.length; i += 2) {
    const [earlier, later] = marks.slice(i, i + 2);
    assert.equal(earlier.data.quarter, later.data.quarter);
    assert.ok(earlier.x < later.x, 'the years should appear side by side');
  }
}

function population({ rows }, { data }) {
  assert.deepEqual(
    rows.map((row) => row.cells.map((cell) => cell.value)),
    data.map((row) => [row.state, row.pop, row.growth, row.income, row.trend]),
  );
  assert.deepEqual(
    rows.map((row) => row.cells[2].formattedValue),
    ['+2.3', '+9.8', '+14.6', '−1.0', '+2.4', '−2.6', '+1.8', '+7.8'],
  );
}

const bitcoin = annotatedLine(['range', 'text', 'text', 'range', 'refline', 'text', 'text']);

function stocks(layout, spec) {
  lineSeries('ticker', ['AAPL', 'MSFT', 'GOOG'])(layout, spec);
  const colors = layout.marks.map((m) => m.stroke);
  assert.deepEqual(colors, ['#2468b4', '#2468b4', '#2468b4']);
}

function revenue({ marks, a11y, tooltipDescriptors }, spec) {
  const labels = marks.map((m) => m.aria.label);
  assert.deepEqual(labels, ['West: 80k', 'East: 103k', 'Central: 60k']);
  assert.deepEqual(a11y.dataTableFallback, [
    ['Sum of revenue', 'region'],
    [80000, 'West'],
    [103000, 'East'],
    [60000, 'Central'],
  ]);
  const tooltips = Array.from(tooltipDescriptors.values(), (t) => [
    t.title,
    ...t.fields.map((f) => f.value),
  ]);
  assert.deepEqual(tooltips, [
    ['West', '$80,000'],
    ['East', '$103,000'],
    ['Central', '$60,000'],
  ]);
  const svg = renderStaticSVG(spec, { ...size, idPrefix: 'revenue' });
  const values = svg.matchAll(/data-label-key="\|([^"]+)"[^>]*>([^<]+)</g);
  assert.deepEqual(
    Array.from(values, (m) => `${m[1]}: ${m[2]}`),
    labels,
  );

  const count = {
    ...spec,
    encoding: { ...spec.encoding, x: { aggregate: 'count', type: 'quantitative' } },
  };
  assert.deepEqual(compileChart(count, size).a11y.dataTableFallback, [
    ['Count', 'region'],
    [2, 'West'],
    [2, 'East'],
    [2, 'Central'],
  ]);
}

function salaries(layout, spec) {
  observations('point', ['salary', 'dept'])(layout, spec);
  const { marks } = layout;
  assert.deepEqual(marks.map((m) => m.data), spec.data);
  const rows = Map.groupBy(marks, (m) => m.data.dept);
  assert.equal(new Set(marks.map((m) => m.cy)).size, rows.size, 'one row per department');
  for (const [dept, dots] of rows)
    assert.equal(new Set(dots.map((m) => m.cy)).size, 1, `${dept} shares a row`);
  const [first, second] = marks;
  const scale = (first.cx - second.cx) / (first.data.salary - second.data.salary);
  for (const { cx, data } of marks)
    assert.ok(Math.abs(cx - first.cx - scale * (data.salary - first.data.salary)) < 1e-6);
  const svg = renderStaticSVG(spec, { ...size, idPrefix: 'salaries' });
  assert.deepEqual(svg.match(/data-mark="\w+"/g), spec.data.map(() => 'data-mark="point"'));
  assert.doesNotMatch(svg, /Stem for/);
}

function stems({ marks }) {
  const dotsAndStems = marks.map(({ type, data }) => [type, data.team, data.wins].join(' '));
  assert.deepEqual(dotsAndStems, ['rect Blue 8', 'point Blue 8', 'rect Gold 5', 'point Gold 5']);
}

function intervals({ marks }) {
  assert.deepEqual(
    marks.map((m) => m.type),
    ['rule', 'tick', 'tick', 'rule', 'tick', 'tick', 'point', 'point'],
  );
  assert.deepEqual(
    marks.flatMap((m) => m.aria?.label ?? []),
    [
      'Local: 12 to 18',
      'Express: 6 to 10',
      'Data point: minutes=15, route=Local',
      'Data point: minutes=8, route=Express',
    ],
  );
  for (const [rule, dot] of [
    [marks[0], marks[6]],
    [marks[3], marks[7]],
  ]) {
    assert.ok(Math.abs(rule.y1 - dot.cy) < 1e-6);
    assert.ok(Math.abs((rule.x1 + rule.x2) / 2 - dot.cx) < 1e-6);
  }
}

function ride(playback) {
  assert.deepEqual([playback.timing.durationMs, playback.timing.autoplay], [1000, false]);
  assert.deepEqual(
    playback.periods.map(({ value }, i) => [
      value,
      ...playback.marksAt(i).map(({ key, mark }) => [key, mark.data.miles, mark.data.elevation]),
    ]),
    [
      [10, ['Sam', 2, 80]],
      [20, ['Sam', 5, 110]],
    ],
  );
}

function network({ nodes, edges }) {
  const labels = nodes.map((node) => node.label);
  const routes = edges.map((edge) => [edge.source, edge.target].join(' to '));
  assert.deepEqual(labels, ['Depot', 'Shop', 'Market']);
  assert.deepEqual(routes, ['Depot to Shop', 'Depot to Market']);
}

const checks = [
  ['1 inflation', inflation],
  ['1 energy by fuel', lineSeries('fuel', ['Coal', 'Solar', 'Wind'])],
  ['2 state ranking', observations('rect', ['change', 'state'])],
  ['2 capacity by source', stacked(['gw', 'country', 'source'], 'country', true)],
  ['3 browser shares', donut],
  ['3 work arrangements', stacked(['year', 'pct', 'type'], 'year', false)],
  ['4 life expectancy', bubbles],
  ['5 monthly highs', observations('rect', ['month', 'high'])],
  ['5 quarterly comparisons', quarters],
  ['6 strip plot', salaries],
  ['7 population table', population, compileTable],
  ['8 annotated prices', bitcoin],
  ['9 stock paths', stocks],
  ['10 regional totals', revenue],
  ['11 stems', stems],
  ['12 interval overlay', intervals],
  ['13 rider playback', ride, compileChartPlayback],
  ['force graph', network, compileGraph],
];

for (const [index, [name, check, compile = compileChart]] of checks.entries()) {
  test(`cookbook ${name}`, () => {
    const input = structuredClone(recipes[index]);
    assert.ok(matches(input), JSON.stringify(matches.errors));
    const validation = validateSpec(input);
    assert.deepEqual(validation, { valid: true, spec: recipes[index], errors: [] });
    check(compile(validation.spec, size), validation.spec);
    assert.deepEqual(input, recipes[index]);
  });
}
assert.deepEqual(recipes.slice(checks.length), [], 'add a behavior check for each new recipe');

for (const [name, spec, path, code, repair] of [
  [
    'raw sales tooltip',
    { ...recipes[13], encoding: { ...recipes[13].encoding, tooltip: [{ field: 'revenue' }] } },
    '/encoding/tooltip/0/field',
    'ENCODING_MISMATCH',
    /aggregate transform/,
  ],
  [
    'stem size',
    { ...recipes[14], mark: { type: 'lollipop', size: 5 } },
    '/mark/size',
    'INVALID_VALUE',
    /point/,
  ],
  [
    'radial graph',
    { ...recipes[17], layout: { type: 'radial' } },
    '/layout/type',
    'INVALID_VALUE',
    /force/,
  ],
]) {
  test(`rejects a cookbook variant with ${name}`, () => {
    const validation = validateSpec(spec);
    assert.deepEqual([validation.valid, validation.spec], [false, null]);
    assert.deepEqual(
      validation.errors.map((e) => [e.path, e.code]),
      [[path, code]],
    );
    assert.match(validation.errors[0].suggestion, repair);
  });
}
