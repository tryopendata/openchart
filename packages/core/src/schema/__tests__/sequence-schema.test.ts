/** The public companion schema and its names in generated guidance. */
import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { sequence } from '../../../../../examples/src/data/chart-sequences';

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
it('documents the public schema subpath and optional runtime in generated guidance', () => {
  const guide = readFileSync(new URL('../../../../../llms.txt', import.meta.url), 'utf8');
  expect(guide).toContain('@opendata-ai/openchart-core/schema/sequence.schema.json');
  expect(guide).toContain('@opendata-ai/openchart-vanilla/sequence');
});
