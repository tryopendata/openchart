/** The documented schema limits of each provider, checked without calling one. */
import { describe, expect, it } from 'vitest';
import {
  anthropicFormat,
  type GenerationField,
  type GenerationSchema,
  openAIFormat,
  prepareChartGeneration,
} from '../index';

function schemaFor(names: string[], type: GenerationField['type'] = 'nominal'): GenerationSchema {
  const fields = names.map((name) => ({ name, type }));
  const generation = prepareChartGeneration({ fields, marks: ['bar', 'line'] });
  if (!generation.ok) throw new Error(JSON.stringify(generation.errors));
  return generation.value.schema;
}
const both = prepareChartGeneration({
  fields: [
    { name: 'region', type: 'nominal' },
    { name: 'revenue', type: 'quantitative' },
  ],
  marks: ['bar', 'line'],
});
if (!both.ok) throw new Error('The shared request is valid.');
const { schema } = both.value;

/** The schema with each reference replaced by its definition. Throws on recursion. */
function inline(node: GenerationSchema, open: string[] = []): GenerationSchema {
  if (node.$ref) {
    const name = node.$ref.slice('#/$defs/'.length);
    if (open.includes(name)) throw new Error(`${name} contains itself`);
    return inline(schema.$defs![name], [...open, name]);
  }
  const { $defs: _, ...rest } = node;
  return {
    ...rest,
    ...(node.items && { items: inline(node.items, open) }),
    ...(node.anyOf && { anyOf: node.anyOf.map((branch) => inline(branch, open)) }),
    ...(node.properties && {
      properties: Object.fromEntries(
        Object.entries(node.properties).map(([key, child]) => [key, inline(child, open)]),
      ),
    }),
  };
}
const childrenOf = (node: GenerationSchema): GenerationSchema[] => [
  ...Object.values(node.properties ?? {}),
  ...(node.anyOf ?? []),
  ...(node.items ? [node.items] : []),
];
const nodes = (node: GenerationSchema): GenerationSchema[] => [
  node,
  ...childrenOf(node).flatMap(nodes),
];
const all = nodes(inline(schema));

describe('the rules both providers share', () => {
  it('closes every object, requires every property and uses no other keywords', () => {
    const allowed = [
      'type',
      'description',
      'enum',
      'properties',
      'required',
      'additionalProperties',
      'items',
      'anyOf',
    ];
    for (const node of all) {
      expect(Object.keys(node).filter((key) => !allowed.includes(key))).toEqual([]);
      if (node.type !== 'object') continue;
      expect(node.additionalProperties).toBe(false);
      expect(node.required).toEqual(Object.keys(node.properties ?? {}));
    }
    expect(schema.type).toBe('object');
  });

  it('gives each branch of a union its own first word', () => {
    for (const { anyOf } of all) {
      const words = (anyOf ?? []).flatMap(
        ({ properties = {} }) => Object.values(properties)[0].enum ?? [],
      );
      expect(new Set(words).size).toBe(words.length);
      expect(words.length).toBeGreaterThanOrEqual(anyOf?.length ?? 0);
    }
  });

  it('stays under 16 unions and 10 levels with both marks', () => {
    const unions = all.filter(({ anyOf, type }) => anyOf || Array.isArray(type));
    expect(unions.length).toBeLessThanOrEqual(16);
    const depth = (node: GenerationSchema): number =>
      1 + Math.max(0, ...childrenOf(node).map(depth));
    expect(depth(inline(schema))).toBeLessThanOrEqual(10);
  });
});

describe('anthropicFormat', () => {
  it('wraps the schema for output_config.format', () => {
    expect(anthropicFormat(schema)).toEqual({ ok: true, value: { type: 'json_schema', schema } });
  });

  it('rejects field names that a change of capitalization would confuse', () => {
    expect(anthropicFormat(schemaFor(['Region', 'store', 'region']))).toEqual({
      ok: false,
      errors: [
        {
          code: 'INVALID_VALUE',
          path: '/fields',
          message:
            'Fields "Region" and "region" differ only in capitalization, which Claude 5.5 and earlier models do not always keep.',
          suggestion: 'Rename one of the columns before building the schema.',
        },
      ],
    });
  });
});

describe('openAIFormat', () => {
  it('wraps the schema for text.format in strict mode', () => {
    expect(openAIFormat(schema)).toEqual({
      ok: true,
      value: { type: 'json_schema', name: 'chart', strict: true, schema },
    });
  });

  it.each([
    ['too many fields', 400, 'f', /^The schema has 1\d{3} enum values; OpenAI accepts 1000\.$/],
    [
      'a list of long names over 250 fields',
      251,
      'x'.repeat(60),
      /^The schema has 1\d{4} characters in one list of field names; OpenAI accepts 15000\.$/,
    ],
    [
      'too much text in all',
      200,
      'x'.repeat(300),
      /^The schema has 1\d{5} characters in names and enum values; OpenAI accepts 120000\.$/,
    ],
  ])('rejects %s', (_name, count, prefix, message) => {
    const names = Array.from({ length: count }, (_, index) => `${prefix}${index}`);
    const result = openAIFormat(schemaFor(names));
    expect(result.ok ? [] : result.errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/fields',
        message: expect.stringMatching(message),
        suggestion: 'Offer the model fewer fields.',
      },
    ]);
  });
});
