/**
 * Behavior tests for the published JSON Schema files.
 *
 * These validate the SHIPPED artifacts (`packages/core/schema/*.json`) against
 * ajv, the same draft-07 validator an LLM tool-use harness would use. They
 * prove three properties the plan requires:
 *
 *   1. Every one of the 19 mark types has a minimal valid spec the schema
 *      accepts (guards against a future mark being added to the types but not
 *      reflected in the generated schema).
 *   2. Hallucinated fields (unknown top-level keys, unknown marks, unknown
 *      encoding channels) are rejected — the mechanic that kills empty-chart
 *      generation failures.
 *   3. Representative realistic specs across chart and table validate.
 *
 * The per-mark specs are built from `MARK_ENCODING_RULES`, the same source the
 * engine validates against, so the coverage tracks the real required-channel
 * matrix rather than a hand-maintained copy.
 */

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv, { type ValidateFunction } from 'ajv';
import { describe, expect, it } from 'vitest';
import { MARK_ENCODING_RULES } from '../../types/encoding';
import { MARK_TYPES } from '../../types/spec';

const schemaDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'schema');

function loadValidator(filename: string): ValidateFunction {
  const schema = JSON.parse(readFileSync(join(schemaDir, filename), 'utf8'));
  // strict:false — the generated schema uses draft-07 with union types that
  // ajv's strict mode flags; allowUnionTypes matches the tool-use posture.
  const ajv = new Ajv({ strict: false, allowUnionTypes: true });
  return ajv.compile(schema);
}

const validateChart = loadValidator('chart.schema.json');
const validateViz = loadValidator('vizspec.schema.json');
const validateTable = loadValidator('table.schema.json');

/** A data row carrying one column of each field type. */
const sampleData = [
  { cat: 'A', amount: 10, when: '2020-01-01' },
  { cat: 'B', amount: 20, when: '2021-01-01' },
];

/** Pick a field of an allowed type for a required channel. */
function fieldForTypes(allowedTypes: string[]): { field: string; type: string } {
  if (allowedTypes.includes('temporal')) return { field: 'when', type: 'temporal' };
  if (allowedTypes.includes('quantitative')) return { field: 'amount', type: 'quantitative' };
  if (allowedTypes.includes('nominal')) return { field: 'cat', type: 'nominal' };
  if (allowedTypes.includes('ordinal')) return { field: 'cat', type: 'ordinal' };
  return { field: 'cat', type: 'nominal' };
}

/**
 * Build a minimal spec the schema should accept for a given mark, from its
 * required channels in MARK_ENCODING_RULES.
 */
function minimalSpecForMark(mark: string): Record<string, unknown> {
  const rules = MARK_ENCODING_RULES[mark as keyof typeof MARK_ENCODING_RULES] ?? {};
  const encoding: Record<string, unknown> = {};
  for (const [channel, rule] of Object.entries(rules)) {
    if (rule?.required) {
      const types = rule.allowedTypes.length ? rule.allowedTypes : ['quantitative'];
      encoding[channel] = fieldForTypes(types);
    }
  }
  // Ensure at least one positional channel so the spec is meaningful.
  if (encoding.x === undefined && encoding.y === undefined) {
    const yTypes = rules.y?.allowedTypes?.length ? rules.y.allowedTypes : ['quantitative'];
    encoding.y = fieldForTypes(yTypes);
  }
  return { mark, data: sampleData, encoding };
}

describe('chart.schema.json', () => {
  it('has a schema definition for exactly the 19 declared mark types', () => {
    // Every MARK_TYPES entry must produce a spec the schema accepts.
    for (const mark of MARK_TYPES) {
      const spec = minimalSpecForMark(mark);
      const valid = validateChart(spec);
      expect(valid, `mark "${mark}" should validate: ${JSON.stringify(validateChart.errors)}`).toBe(
        true,
      );
    }
  });

  it('rejects an unknown mark type', () => {
    const spec = {
      mark: 'notarealmark',
      data: sampleData,
      encoding: { y: fieldForTypes(['quantitative']) },
    };
    expect(validateChart(spec)).toBe(false);
  });

  it('rejects a hallucinated top-level field', () => {
    const spec = {
      mark: 'bar',
      data: sampleData,
      encoding: { y: { field: 'amount', type: 'quantitative' } },
      totallyMadeUpField: 42,
    };
    expect(validateChart(spec)).toBe(false);
  });

  it('rejects a hallucinated encoding channel', () => {
    const spec = {
      mark: 'bar',
      data: sampleData,
      encoding: { notAChannel: { field: 'amount', type: 'quantitative' } },
    };
    expect(validateChart(spec)).toBe(false);
  });

  it('accepts a realistic bar chart with chrome and a color legend', () => {
    const spec = {
      mark: 'bar',
      data: [
        { language: 'Python', popularity: 29 },
        { language: 'JavaScript', popularity: 24 },
      ],
      encoding: {
        x: { field: 'popularity', type: 'quantitative' },
        y: { field: 'language', type: 'nominal' },
        color: { field: 'popularity', type: 'quantitative' },
      },
      chrome: { title: 'Python leads', source: 'Source: survey' },
    };
    expect(validateChart(spec), JSON.stringify(validateChart.errors)).toBe(true);
  });

  it('accepts partial encoding overrides for compact legends', () => {
    const spec = {
      ...minimalSpecForMark('line'),
      overrides: {
        compact: {
          endpointLabels: false,
          legend: { show: true, position: 'top', maxRows: 3 },
          encoding: {
            x: { axis: { tickCount: 3 } },
            color: { scale: { range: ['#0e7490', '#c2410c'] } },
          },
        },
      },
    };
    for (const validate of [validateChart, validateViz]) {
      expect(validate(spec), JSON.stringify(validate.errors)).toBe(true);
    }
  });

  it.each([
    { name: 'constant color', encoding: { color: { value: '#0e7490' } } },
    {
      name: 'conditional color',
      encoding: { color: { condition: { test: 'datum.amount > 10', value: '#0e7490' } } },
    },
    { name: 'binning', encoding: { x: { bin: true } } },
    { name: 'time units', encoding: { x: { timeUnit: 'year' } } },
    { name: 'named color schemes', encoding: { color: { scale: { scheme: 'blues' } } } },
    { name: 'reversed color scales', encoding: { color: { scale: { reverse: true } } } },
    { name: 'null axis shorthand', encoding: { x: { axis: null } } },
    ...[
      'tooltip',
      'facet',
      'row',
      'column',
      'detail',
      'key',
      'text',
      'theta',
      'x2',
      'y2',
      'opacity',
      'angle',
      'strokeDash',
    ].map((channel) => ({
      name: `${channel} channel`,
      encoding: { [channel]: { scale: { range: [0, 1] } } },
    })),
  ])('rejects unsupported $name in breakpoint encoding overrides', ({ encoding }) => {
    const spec = {
      ...minimalSpecForMark('line'),
      overrides: { compact: { encoding } },
    };
    for (const validate of [validateChart, validateViz]) {
      expect(validate(spec)).toBe(false);
    }
  });
});

describe('timeUnit in the published schemas', () => {
  const onChannel = (timeUnit: unknown) => ({
    mark: 'bar',
    data: [{ date: '2021-01-01', v: 1 }],
    encoding: {
      x: { field: 'date', type: 'ordinal', timeUnit },
      y: { field: 'v', type: 'quantitative', aggregate: 'sampleStdev' },
    },
  });
  const onTransform = (week: unknown) => ({
    ...onChannel(undefined),
    transform: [{ timeUnit: 'yearweek', field: 'date', as: 'period', week }],
  });

  it('accepts a bare unit, the object form and both week conventions', () => {
    const units = ['yearweek', { unit: 'yearweek' }, { unit: 'week', week: 'iso' }];
    const full = { unit: 'yearweek', week: 'sunday', utc: true, output: 'start' };
    for (const validate of [validateChart, validateViz]) {
      for (const unit of [...units, full]) expect(validate(onChannel(unit))).toBe(true);
      for (const week of ['iso', 'sunday']) expect(validate(onTransform(week))).toBe(true);
    }
  });

  it('rejects an unknown convention, a missing unit and an unknown option', () => {
    const forms = [{ unit: 'week', week: 'monday' }, { week: 'iso' }, { unit: 'week', from: 1 }];
    for (const validate of [validateChart, validateViz]) {
      for (const form of forms) expect(validate(onChannel(form))).toBe(false);
      expect(validate(onTransform('monday'))).toBe(false);
    }
  });
});

describe('vizspec.schema.json', () => {
  it('marks race timing as deprecated with a boolean and names the playback option to use', () => {
    const viz = JSON.parse(readFileSync(join(schemaDir, 'vizspec.schema.json'), 'utf8'));
    const fields: Record<string, { deprecated?: unknown; description: string }> =
      viz.definitions.RaceConfig.properties;
    const deprecated = Object.entries(fields)
      .filter(([, field]) => 'deprecated' in field)
      .map(([name, field]) => [
        name,
        field.deprecated,
        field.description.endsWith(` Deprecated. Use \`playback.${name}\`.`),
      ]);
    // JSON Schema 2020-12, which LLM tool schemas are checked against, allows only a boolean.
    expect(deprecated).toEqual(
      ['duration', 'step', 'gaps', 'holdEnd', 'loop', 'autoplay', 'controls', 'period'].map(
        (name) => [name, true, true],
      ),
    );
    expect(Object.keys(fields).filter((name) => !('deprecated' in fields[name]))).toEqual([
      'top',
      'swap',
      'rescale',
      'summary',
    ]);
  });

  it('accepts a chart spec (mark-discriminated union member)', () => {
    expect(validateViz(minimalSpecForMark('line'))).toBe(true);
  });

  it('accepts a table spec (type-discriminated union member)', () => {
    const spec = {
      type: 'table',
      data: sampleData,
      columns: [{ key: 'cat' }, { key: 'amount' }],
    };
    expect(validateViz(spec), JSON.stringify(validateViz.errors)).toBe(true);
  });

  it('rejects a spec that is neither a chart nor any known type', () => {
    expect(validateViz({ nonsense: true })).toBe(false);
  });

  it('accepts a graph spec exercising every Phase-1 motion/api field', () => {
    const spec = {
      type: 'graph',
      nodes: [
        { id: 'a', group: 'x', weight: 3 },
        { id: 'b', group: 'y', weight: 1 },
      ],
      edges: [{ source: 'a', target: 'b', kind: 'ref' }],
      encoding: {
        nodeColor: { field: 'group', type: 'nominal', sort: 'ascending', highlight: ['x'] },
        nodeSize: {
          field: 'weight',
          type: 'quantitative',
          scale: { type: 'linear', range: [3, 14] },
        },
        nodeOpacity: { field: 'weight', type: 'quantitative' },
        edgeColor: { field: 'kind', type: 'nominal', sort: ['ref'] },
        edgeStyle: { field: 'kind', type: 'nominal' },
      },
      layout: { type: 'force', seed: 7, energy: 'energetic', settle: 'thorough', warmup: 100 },
      animation: { enter: { duration: 600 }, camera: { ease: 'smooth' }, hover: false },
      interaction: {
        hover: { mode: 'category', dimOpacity: 0.2 },
        select: { flyTo: true },
        cursorRepulsion: { radius: 80, strength: 30 },
        springyDrag: true,
      },
      legend: { interactive: true, counts: true },
    };
    expect(validateViz(spec), JSON.stringify(validateViz.errors)).toBe(true);
  });

  it('rejects an unknown energy preset on a graph layout', () => {
    const spec = {
      type: 'graph',
      nodes: [{ id: 'a' }],
      edges: [],
      layout: { type: 'force', energy: 'nuclear' },
    };
    expect(validateViz(spec)).toBe(false);
  });
});

describe('animation ease presets', () => {
  const animation = { enter: { ease: 'gentle' } };
  const chart = {
    mark: 'bar',
    data: [{ cat: 'A', amount: 10 }],
    encoding: {
      x: { field: 'cat', type: 'nominal' },
      y: { field: 'amount', type: 'quantitative' },
    },
    animation,
  };
  const table = { type: 'table', data: sampleData, columns: [{ key: 'cat' }], animation };

  it.each(['smooth', 'snappy', 'gentle'])('accepts ease %s on charts and tables', (ease) => {
    const a = { enter: { ease } };
    expect(validateChart({ ...chart, animation: a }), JSON.stringify(validateChart.errors)).toBe(
      true,
    );
    expect(validateViz({ ...chart, animation: a }), JSON.stringify(validateViz.errors)).toBe(true);
    expect(validateTable({ ...table, animation: a }), JSON.stringify(validateTable.errors)).toBe(
      true,
    );
  });

  it('rejects an unknown ease', () => {
    const bad = { ...chart, animation: { enter: { ease: 'linear' } } };
    expect(validateChart(bad)).toBe(false);
  });
});

describe('table.schema.json', () => {
  it('accepts a table with formatted columns', () => {
    const spec = {
      type: 'table',
      data: sampleData,
      columns: [
        { key: 'cat', label: 'Category' },
        { key: 'amount', format: '.0f', align: 'right' },
      ],
      search: true,
    };
    expect(validateTable(spec), JSON.stringify(validateTable.errors)).toBe(true);
  });

  it('rejects a hallucinated top-level field on a table', () => {
    const spec = {
      type: 'table',
      data: sampleData,
      columns: [{ key: 'cat' }],
      madeUp: true,
    };
    expect(validateTable(spec)).toBe(false);
  });
});

describe('geographic label authoring schema', () => {
  const map = {
    type: 'map',
    geo: { features: {}, projection: 'identity' },
    data: [{ id: 'area', caption: 'Authored name', score: 10 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'score', type: 'quantitative' },
    },
  };
  it('keeps label-free maps valid and accepts explicit text channels and typed callout anchors', () => {
    expect(validateViz(map)).toBe(true);
    for (const anchor of [
      { kind: 'feature', id: 'area' },
      { kind: 'point', id: 1 },
      { kind: 'coordinate', space: 'source', x: 10, y: 20 },
      { kind: 'coordinate', space: 'geographic', x: -97, y: 30 },
    ]) {
      const valid = validateViz({
        ...map,
        encoding: {
          ...map.encoding,
          text: { field: 'caption', type: 'nominal' },
          textPriority: { field: 'score', type: 'quantitative' },
        },
        callouts: [
          {
            id: 'finding',
            anchor,
            text: 'A finding',
            subtitle: 'Exact authored text',
            minZoom: 1,
            maxZoom: 4,
            maxWidth: 240,
            offset: { dx: 0, dy: 0 },
          },
        ],
      });
      expect(valid, JSON.stringify(validateViz.errors)).toBe(true);
    }
  });
  it('rejects malformed coordinate and entity anchors instead of accepting an extension bag', () => {
    for (const anchor of [
      { kind: 'coordinate', space: 'pixels', x: 0, y: 0 },
      { kind: 'coordinate', space: 'source', x: 10 },
      { kind: 'feature', id: {} },
      { kind: 'unknown', id: 'area' },
    ])
      expect(
        validateViz({ ...map, callouts: [{ id: 'finding', anchor, text: 'A finding' }] }),
      ).toBe(false);
  });
  it('does not introduce geographic callouts into Cartesian charts', () => {
    expect(
      validateChart({
        mark: 'bar',
        data: sampleData,
        encoding: {
          x: { field: 'cat', type: 'nominal' },
          y: { field: 'amount', type: 'quantitative' },
        },
        callouts: [{ id: 'finding', anchor: { kind: 'feature', id: 'area' }, text: 'A finding' }],
      }),
    ).toBe(false);
  });
});
