/** The public companion schema and its names in both generated authoring guides. */
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { sequence } from '../../../../../examples/src/data/chart-sequences';
import type { SequenceSpec } from '../../types/sequence';

it('accepts the reference companion and rejects unknown versions, unsupported views and predicates', () => {
  const schema = JSON.parse(
    readFileSync(new URL('../../../schema/sequence.schema.json', import.meta.url), 'utf8'),
  );
  const accepts = new Ajv({ strict: false }).compile(schema);
  const spec = sequence();
  expect(accepts(spec), JSON.stringify(accepts.errors)).toBe(true);
  for (const invalid of [
    { ...spec, version: 2 },
    { ...spec, start: 'always' },
    { ...spec, steps: [{ ...spec.steps[0], spec: { data: [] } }] },
    {
      ...spec,
      steps: [{ ...spec.steps[1], spec: { transform: [{ filter: { field: 'Region', lt: 1 } }] } }],
    },
    { ...spec, annotations: [{ id: 'low', type: 'text', text: 'low', point: { or: [] } }] },
  ])
    expect(accepts(invalid), JSON.stringify(invalid)).toBe(false);
});

const schema = JSON.parse(
  readFileSync(new URL('../../../schema/sequence.schema.json', import.meta.url), 'utf8'),
);
const accepts = new Ajv({ allowUnionTypes: true }).compile(schema);
const step = { id: 'return', atMs: 1000, durationMs: 0, spec: {} };
const base = { version: 1, steps: [step] } satisfies SequenceSpec;
const note = { id: 'low', type: 'text', text: 'April low' } as const;
const position = { x: '2024-04-01', y: 42 };
const north = { field: 'Region', equal: 'North' };

function expectRejected(inputs: unknown[]) {
  expect(inputs.filter((input) => accepts(input))).toEqual([]);
}

it('accepts an independent opening view, explicit limits, both curves and a cut back to base', () => {
  const companion: SequenceSpec = {
    version: 1,
    start: 'manual',
    intro: {
      style: 'fade',
      durationMs: 250,
      spec: { transform: [{ filter: { field: 'Region', oneOf: ['North', 'West'] } }] },
    },
    annotations: [
      { ...note, ...position, connector: { type: 'curve', arrow: true } },
      { id: 'target', type: 'refline', y: 50, style: 'dashed' },
      { id: 'window', type: 'range', x1: '2024-03-01', x2: '2024-06-01', y1: 40, y2: 60 },
    ],
    steps: [
      {
        id: 'detail',
        name: 'Spring detail',
        atMs: 250,
        durationMs: 750,
        ease: 'gentle',
        spec: {
          encoding: { y: { scale: { domain: [0, 140] } } },
          annotations: [
            { ref: 'low' },
            { ref: 'target', visible: true },
            { ref: 'window', visible: false },
          ],
        },
      },
      { ...step, ease: 'smooth' },
    ],
  };
  expect(accepts(companion), JSON.stringify(accepts.errors)).toBe(true);
});

it('accepts nested comparisons that locate one observation in the rates example', () => {
  const companion: SequenceSpec = {
    ...sequence(),
    annotations: [
      { id: 'spring', type: 'refline', x: '2024-03-01' },
      {
        ...note,
        point: {
          and: [
            north,
            {
              and: [
                { field: 'Rate', valid: true },
                { field: 'Rate', range: [41, 43] },
              ],
            },
            { field: 'Rate', gte: 42 },
            { field: 'Rate', lt: 43 },
          ],
        },
      },
    ],
  };
  expect(accepts(companion), JSON.stringify(accepts.errors)).toBe(true);
});

it('allows an intro alone or an immediate first step without optional names', () => {
  const introOnly: SequenceSpec = {
    version: 1,
    intro: { style: 'draw', durationMs: 1 },
    steps: [],
  };
  const cut: SequenceSpec = {
    version: 1,
    intro: { style: 'none', durationMs: 0 },
    steps: [{ ...step, atMs: 0 }],
  };
  expect(accepts(introOnly)).toBe(true);
  expect(accepts(cut)).toBe(true);
});

it('rejects unsupported discriminators and misplaced chart or playback keys', () => {
  expectRejected([
    { ...base, version: '1' },
    { ...base, loop: true },
    { ...base, intro: { style: 'slide', durationMs: 100 } },
    { ...base, steps: [{ ...step, ease: 'linear' }] },
    { ...base, steps: [{ ...step, delay: 1 }] },
    {
      ...base,
      steps: [
        { ...step, spec: { encoding: { y: { scale: { domain: 'filtered', clamp: true } } } } },
      ],
    },
    { ...base, annotations: [{ id: 'target', type: 'rule', y: 42 }] },
    { ...base, annotations: [{ ...note, ...position, anchor: 'center' }] },
  ]);
});

it('distinguishes an opening alone from an empty timeline and reserves its ID', () => {
  expect(accepts({ version: 1, steps: [], intro: { style: 'draw', durationMs: 1 } })).toBe(true);
  expect(accepts({ ...base, intro: { style: 'none', durationMs: 0 } })).toBe(true);
  expectRejected([
    { version: 1, steps: [] },
    { version: 1, steps: [], intro: { style: 'draw', durationMs: 0 } },
    { ...base, intro: { style: 'none', durationMs: 120 } },
    { ...base, steps: [{ ...step, id: 'intro' }] },
  ]);
});

it('requires whole nonnegative safe milliseconds and nonblank step identifiers and names', () => {
  expectRejected([
    { ...base, intro: { style: 'fade' } },
    { ...base, intro: { style: 'draw', durationMs: -1 } },
    ...[
      { id: 'one', durationMs: 1, spec: {} },
      { id: 'one', atMs: 0, spec: {} },
      { ...step, atMs: 0.5 },
      { ...step, durationMs: Number.MAX_SAFE_INTEGER + 1 },
      { ...step, id: ' ' },
      { ...step, name: '' },
    ].map((invalid) => ({ version: 1, steps: [invalid] })),
  ]);
});

it('requires one series filter and typed pairs for explicit domains', () => {
  const transform = { filter: north };
  const views = [
    { transform: [] },
    { transform: [transform, transform] },
    { transform: [{ filter: { field: 'Region', oneOf: [] } }] },
    { transform: [{ filter: { ...north, oneOf: ['North'] } }] },
    { encoding: { x: { scale: { domain: ['2024-03-01'] } } } },
    { encoding: { x: { scale: { domain: 'filtered' } } } },
    { encoding: { y: { scale: { domain: [40, 50, 60] } } } },
    { encoding: { y: { scale: { domain: ['40', 60] } } } },
    { annotations: [{ ref: 'low', visible: 1 }] },
    { annotations: [{ ref: ' ' }] },
  ];
  expectRejected(views.map((spec) => ({ version: 1, steps: [{ ...step, spec }] })));
});

it('requires complete, unambiguous coordinates and an ID on each note', () => {
  const notes = [
    { type: 'text', text: 'April', ...position },
    { ...note, ...position, id: '' },
    { ...note, ...position, text: ' ' },
    { ...note, ...position, point: north },
    { ...note, x: position.x },
    { id: 'target', type: 'refline' },
    { id: 'target', type: 'refline', ...position },
    { id: 'spring', type: 'range' },
    { id: 'spring', type: 'range', x1: position.x },
    { id: 'spring', type: 'range', x1: position.x, x2: '2024-06-01', y2: 50 },
  ];
  expectRejected(notes.map((annotation) => ({ ...base, annotations: [annotation] })));
});

it('rejects malformed comparisons at any depth of a point predicate', () => {
  const predicates = [
    { and: [] },
    { and: [north, { and: [{ field: 'Rate', range: [42] }] }] },
    { field: 'Rate', gt: 41, lte: 43 },
    { field: 'Rate', valid: 'true' },
    { field: 'Region', oneOf: [null] },
    { field: ' ', equal: 42 },
    { ...north, negate: true },
  ];
  expectRejected(predicates.map((point) => ({ ...base, annotations: [{ ...note, point }] })));
});

it.each([
  'llms.txt',
  'llms-full.txt',
])('%s names the companion workflow and separate GIF API', (file) => {
  const guide = readFileSync(new URL(`../../../../../${file}`, import.meta.url), 'utf8');
  const entries = [
    '@opendata-ai/openchart-core/schema/sequence.schema.json',
    '@opendata-ai/openchart-vanilla/sequence',
    'sequenceCapability',
    'validateSequence',
    'prepareSequence',
    'chartSequence',
    'onSequenceDiagnostic',
    'exportSpecSequence',
    './docs/chart-sequences.md',
  ];
  expect(entries.filter((entry) => !guide.includes(entry))).toEqual([]);
});
