/**
 * Authored chart and layer documents are checked once, as written, before sugar can move or
 * drop a field. Every chart entry point reports the same errors at the same authored pointers
 * and leaves the caller's object untouched.
 */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { prepareChartSpec } from '../../compile/prepare';
import { compileChart, compileChartPlayback, compileLayer, validateSpec } from '../../index';
import { compile } from '../index';
import type { ValidationError } from '../types';

const size = { width: 600, height: 400 };
const data = [
  { month: 'Jan', sales: 10, region: 'North' },
  { month: 'Feb', sales: 12, region: 'South' },
];
const encoding = {
  x: { field: 'month', type: 'nominal' },
  y: { field: 'sales', type: 'quantitative' },
};
const bar = { mark: 'bar', data, encoding };
const leaf = { mark: 'bar', encoding };

/** The thrown message for a list of authored errors, one line each with its pointer. */
function thrown(errors: ValidationError[]): string {
  const lines = errors.map((e) =>
    e.message.includes(e.path) ? e.message : `${e.path}: ${e.message}`,
  );
  return ['Invalid spec:', ...lines].join('\n');
}

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).not.toBeInstanceOf(TypeError);
    expect(error).not.toBeInstanceOf(RangeError);
    return (error as Error).message;
  }
  throw new Error('Expected the entry point to reject the spec');
}

const unknownField = (path: string, at: string, suggestion: string): ValidationError => ({
  code: 'INVALID_VALUE',
  path,
  message: `Unknown field "${path.split('/').pop()}" at ${at}`,
  suggestion,
});

const cyclic: Record<string, unknown> = { data, layer: [leaf] };
(cyclic.layer as unknown[]).push(cyclic);

const invalid: [string, Record<string, unknown>, ValidationError[]][] = [
  [
    'an unknown type discriminator',
    { type: 'pie', data },
    [
      {
        code: 'INVALID_VALUE',
        path: '/type',
        message: 'Spec error: type "pie" is not a spec type',
        suggestion:
          'Use type "table", "graph", "sankey", "tilemap", "map", "barlist" or "race". Charts take no type: set mark (e.g. mark: "bar") or a layer array.',
      },
    ],
  ],
  [
    'a mark of the wrong primitive type',
    { ...bar, mark: 7 },
    [
      {
        code: 'INVALID_VALUE',
        path: '/mark',
        message:
          'Spec error: "7" is not a valid mark type. Valid mark types: bar, line, area, point, circle, arc, text, rule, tick, rect, lollipop, beeswarm, range, errorbar, waffle, calendar, parliament, histogram, density',
        suggestion:
          'Change mark to one of: bar, line, area, point, circle, arc, text, rule, tick, rect, lollipop, beeswarm, range, errorbar, waffle, calendar, parliament, histogram, density',
      },
    ],
  ],
  [
    'a null required channel',
    { ...bar, encoding: { ...encoding, x: null } },
    [
      {
        code: 'MISSING_FIELD',
        path: '/encoding/x',
        message: 'Spec error: bar chart requires encoding.x but none was provided',
        suggestion:
          'Add encoding.x with a field from your data (month, sales, region) and type (quantitative or nominal or ordinal or temporal). Example: x: { field: "month", type: "quantitative" }',
      },
    ],
  ],
  [
    'a null optional object, which omission would allow',
    { ...bar, chrome: null },
    [
      {
        code: 'INVALID_TYPE',
        path: '/chrome',
        message: 'Chrome must be an object of text elements.',
        suggestion: 'Use string text or a text object with a string text property.',
      },
    ],
  ],
  [
    'a wrapped data array of the wrong shape',
    { ...bar, data: { values: 'Jan,10' } },
    [
      {
        code: 'INVALID_TYPE',
        path: '/data/values',
        message: 'Spec error: "data.values" must be an array',
        suggestion:
          'Provide the rows inline as data: [...] or data: { values: [...] }, e.g. data: [{ x: 1, y: 2 }].',
      },
    ],
  ],
  [
    'a primitive inside an array of channel objects',
    {
      ...bar,
      encoding: { ...encoding, tooltip: [{ field: 'sales', type: 'quantitative' }, 3] },
    },
    [
      {
        code: 'INVALID_TYPE',
        path: '/encoding/tooltip/1',
        message: 'Expected object at /encoding/tooltip/1, got 3',
        suggestion: 'Provide object here.',
      },
    ],
  ],
  [
    'a channel that mixes a field definition with a constant value',
    {
      ...bar,
      encoding: { ...encoding, color: { value: 'red', field: 'region', type: 'nominal' } },
    },
    [
      unknownField(
        '/encoding/color/value',
        '/encoding/color',
        'Remove it. Allowed fields: field, type, interval, aggregate, axis, scale, stack, bin, timeUnit, sort and 4 more.',
      ),
    ],
  ],
  [
    'a Vega-Lite string condition test',
    {
      ...bar,
      encoding: {
        ...encoding,
        color: { condition: { test: 'datum.sales > 11', value: 'red' }, value: 'gray' },
      },
    },
    [
      {
        code: 'INVALID_TYPE',
        path: '/encoding/color/condition/test',
        message: 'Expected object at /encoding/color/condition/test, got "datum.sales > 11"',
        suggestion: 'Provide object here.',
      },
    ],
  ],
  [
    'a constant size that sugar would drop',
    { ...bar, mark: 'point', encoding: { ...encoding, size: { value: 'big' } } },
    [
      {
        code: 'INVALID_TYPE',
        path: '/encoding/size/value',
        message: 'Spec error: encoding.size.value must be a number',
        suggestion:
          'Use a radius in px, e.g. size: { value: 5 }, or an area in px^2, e.g. size: { value: 79, sizeUnit: "area" }.',
      },
    ],
  ],
  [
    'a constant opacity that layer sugar would drop',
    { data, layer: [{ ...leaf, encoding: { ...encoding, opacity: { value: 'half' } } }] },
    [
      {
        code: 'INVALID_TYPE',
        path: '/layer/0/encoding/opacity/value',
        message: 'Spec error: encoding.opacity.value must be a number',
        suggestion: 'Use an opacity from 0 to 1, e.g. opacity: { value: 0.6 }.',
      },
    ],
  ],
  [
    'a retired field inside a layer child',
    { data, layer: [{ ...leaf, labels: { offsets: {} } }] },
    [
      {
        code: 'INVALID_VALUE',
        path: '/layer/0/labels/offsets',
        message:
          '/layer/0/labels/offsets was removed in v9. Use endpointLabels. Run migrateSpecV8 on older documents before compiling.',
        suggestion: 'Run migrateSpecV8 on older documents before compiling.',
      },
    ],
  ],
  [
    'a typo in a nested leaf that inherits its other channels',
    {
      data,
      encoding,
      layer: [
        {
          layer: [
            { mark: 'bar', encoding: { y: { field: 'sales', type: 'quantitative', axs: {} } } },
          ],
        },
      ],
    },
    [
      {
        code: 'INVALID_VALUE',
        path: '/layer/0/layer/0/encoding/y/axs',
        message: 'Unknown field "axs" at /layer/0/layer/0/encoding/y',
        suggestion: 'Rename it. Did you mean "axis"?',
      },
    ],
  ],
  [
    'a layer that contains itself',
    cyclic,
    [
      {
        code: 'INVALID_VALUE',
        path: '/layer/1',
        message: 'Circular reference at /layer/1',
        suggestion: 'Specs must be plain JSON trees. Replace the repeated object with a copy.',
      },
    ],
  ],
];

describe('strict authored chart input', () => {
  for (const [name, spec, errors] of invalid) {
    it(`reports ${name} at its authored pointer from every entry point`, () => {
      const before = structuredClone(spec);
      expect(validateSpec(spec).errors).toEqual(errors);
      const expected = thrown(errors);
      const entries: [string, () => unknown][] = [
        ['compile', () => compile(spec as never)],
        ['compileChart', () => compileChart(spec as never, size)],
        ['prepareChartSpec', () => prepareChartSpec(spec, size)],
        ['compileChartPlayback', () => compileChartPlayback(spec as never, size)],
      ];
      if (Array.isArray(spec.layer))
        entries.push(['compileLayer', () => compileLayer(spec as never, size)]);
      expect(entries.map(([entry, run]) => [entry, messageOf(run)])).toEqual(
        entries.map(([entry]) => [entry, expected]),
      );
      expect(spec).toEqual(before);
    });
  }

  it('accepts a leaf object shared by two layers and draws it twice', () => {
    const aliased = { data, layer: [leaf, leaf] };
    const copied = structuredClone(aliased);
    expect(validateSpec(aliased).errors).toEqual([]);
    const marks = compileLayer(aliased as LayerSpec, size).marks;
    expect(marks).toEqual(compileLayer(copied as LayerSpec, size).marks);
    expect(marks.filter((mark) => mark.type === 'rect')).toHaveLength(4);
  });

  it('keeps data columns named like spec options, wrapped or not', () => {
    const rows = data.map((row) => ({
      ...row,
      chrome: 'news',
      type: 'x',
      mark: 'line',
      layer: [],
      encoding: {},
      'typo~/': 0,
    }));
    for (const spec of [
      { ...bar, data: rows },
      { ...bar, data: { values: rows } },
    ]) {
      expect(validateSpec(spec).errors).toEqual([]);
      expect(compile(spec as never).spec.data).toEqual(rows);
      const bars = compileChart(spec as ChartSpec, size).marks.filter((m) => m.type === 'rect');
      expect(bars.map((m) => (m.type === 'rect' ? m.data : null))).toEqual(rows);
    }
  });

  it('accepts the density fields a density mark computes before its transform exists', () => {
    const rows = [450, 480, 520, 700, 720, 760].map((amount, i) => ({
      amount,
      who: i < 3 ? 'Small' : 'Large',
    }));
    const spec = {
      mark: 'density',
      data: rows,
      encoding: {
        x: { field: 'amount', type: 'quantitative' },
        y: { field: 'density', type: 'quantitative', stack: 'zero' },
        color: { field: 'who', type: 'nominal' },
      },
    };
    expect(validateSpec(spec).errors).toEqual([]);
    const areas = compileChart(spec as ChartSpec, size).marks.filter((m) => m.type === 'area');
    expect(areas.map((m) => (m.type === 'area' ? m.seriesKey : null)).sort()).toEqual([
      'Large',
      'Small',
    ]);
  });

  it('accepts a numeric constant size and draws every point at that radius', () => {
    const spec = { ...bar, mark: 'point', encoding: { ...encoding, size: { value: 7 } } };
    expect(validateSpec(spec).errors).toEqual([]);
    const points = compileChart(spec as ChartSpec, size).marks;
    expect(points.map((m) => (m.type === 'point' ? m.r : m.type))).toEqual([7, 7]);
  });
});

describe('strict input of the wrong kind', () => {
  it('rejects a single-mark chart passed to compileLayer', () => {
    expect(messageOf(() => compileLayer(bar as unknown as LayerSpec, size))).toBe(
      'compileLayer received a chart spec without a layer array. Use compileChart instead.',
    );
  });

  it('rejects a chart without encoding.time passed to compileChartPlayback', () => {
    for (const spec of [bar, { data, layer: [leaf] }])
      expect(messageOf(() => compileChartPlayback(spec as unknown as ChartSpec, size))).toBe(
        'compileChartPlayback needs a chart with encoding.time. Use compileChart instead.',
      );
  });

  it('rejects a mark on a Sankey diagram', () => {
    const sankey = {
      type: 'sankey',
      mark: 'bar',
      data: [{ from: 'A', to: 'B', amount: 1 }],
      encoding: {
        source: { field: 'from', type: 'nominal' },
        target: { field: 'to', type: 'nominal' },
        value: { field: 'amount', type: 'quantitative' },
      },
    };
    const error = unknownField(
      '/mark',
      'the top level',
      'Remove it. Allowed fields: type, data, encoding, nodeWidth, nodePadding, nodeAlign, iterations, linkStyle, linkOpacity, other and 10 more.',
    );
    expect(validateSpec(sankey).errors).toEqual([error]);
    expect(messageOf(() => compile(sankey as never))).toBe(thrown([error]));
  });

  it('rejects a graph stagger in milliseconds with the migration hint', () => {
    const graph = {
      type: 'graph',
      nodes: [{ id: 'a' }],
      edges: [],
      animation: { enter: { stagger: 50 } },
    };
    const error: ValidationError = {
      code: 'INVALID_TYPE',
      path: '/animation/enter/stagger',
      message: 'Graph animation.enter.stagger must be true or false.',
      suggestion:
        'Graphs reveal nodes in layout order. Use stagger: true or false, or run migrateSpecV9.',
    };
    expect(validateSpec(graph).errors).toEqual([error]);
    expect(messageOf(() => compile(graph as never))).toBe(thrown([error]));
  });
});

it('rejects a null drawing configuration at the original field in every chart entry', () => {
  const invalid = {
    ...bar,
    mark: 'line',
    encoding: { ...encoding, x: { ...encoding.x, type: 'ordinal' } },
    youDrawIt: null,
  };
  const errors = [
    {
      path: '/youDrawIt',
      code: 'INVALID_TYPE',
      message: 'Expected object at /youDrawIt, got null',
      suggestion: 'Provide object here.',
    },
  ];
  expect(validateSpec(invalid)).toEqual({ valid: false, spec: null, errors });
  for (const run of [() => compile(invalid), () => compileChart(invalid, size)]) {
    expect(run).toThrow(expect.objectContaining({ code: 'INVALID_SPEC', errors }));
  }
});

describe('malformed discriminators', () => {
  const cyclicType: Record<string, unknown> = {};
  cyclicType.self = cyclicType;
  const invalid = { toString: 'ordinary data' };
  it.each([
    [
      'a non-callable toString on a mark',
      { ...bar, mark: invalid },
      ['/mark/type MISSING_FIELD', '/mark/toString INVALID_VALUE'],
    ],
    [
      'a nested invalid mark type',
      { ...bar, mark: { type: invalid } },
      ['/mark/type INVALID_TYPE'],
    ],
    [
      'an invalid layer mark',
      { data, layer: [{ ...leaf, mark: invalid }] },
      ['/layer/0/mark/type MISSING_FIELD', '/layer/0/mark/toString INVALID_VALUE'],
    ],
    ['a non-string type', { ...bar, type: invalid }, ['/type INVALID_VALUE']],
    ['a null transform', { ...bar, transform: [null] }, ['/transform/0 INVALID_TYPE']],
    ['a cyclic discriminator', { type: cyclicType }, ['/type INVALID_VALUE']],
    ['an integer outside JSON', { type: 5n }, ['/type INVALID_VALUE']],
    [
      'a cyclic channel on an arc',
      { data, mark: 'arc', encoding: { y: cyclicType } },
      [
        '/encoding/theta MISSING_FIELD',
        '/encoding/color MISSING_FIELD',
        '/encoding/y/self INVALID_VALUE',
        '/encoding/y/field MISSING_FIELD',
      ],
    ],
  ] as const)('rejects %s at the authored pointer', (_name, doc, expected) => {
    const result = validateSpec(doc);
    expect(result.valid).toBe(false);
    expect(result.errors.map((error) => `${error.path} ${error.code}`)).toEqual(expected);
    expect(messageOf(() => compile(doc))).toBe(thrown(result.errors));
    expect(messageOf(() => compileChart(doc as unknown as ChartSpec, size))).toBe(
      thrown(result.errors),
    );
  });
});
