#!/usr/bin/env node
/**
 * Generate JSON Schema files for the openchart spec surface.
 *
 * Reads the hand-written TypeScript types in
 * `packages/core/src/types/schema-roots.ts` and emits four schema files into
 * `packages/core/schema/`:
 *
 *   - vizspec.schema.json  Full VizSpec union (every spec kind). Usable as a
 *                          plain, non-strict Anthropic tool `input_schema`.
 *   - chart.schema.json    ChartSpec subset (all 19 marks). The LLM workhorse.
 *   - table.schema.json    TableSpec subset.
 *   - sequence.schema.json Separate SequenceSpec companion for a chart.
 *
 * Chart schemas then go through scripts/schema/: generic copies such as
 * `LayerSpec<DataRow>` fold into their canonical definitions, the ChartSpec
 * union is hoisted into a shared `ChartSpecBase` plus per-mark definitions
 * (chart-union.mjs), and the authored forms the compiler accepts beyond the
 * TypeScript types are added: the `{ values }` data wrapper, fieldless count
 * channels, inferred field types and layer leaves that inherit data and channels
 * (authored-forms.mjs). Every reference must resolve before a file is written.
 *
 * Run `node scripts/generate-schema.mjs`. Pass `--check` to fail (exit 1) if
 * the committed files differ from a fresh generation (used by CI to guarantee
 * the schema never drifts from `spec.ts`).
 *
 * When the spec types change, re-run without `--check` and commit the result.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGenerator } from 'ts-json-schema-generator';
import { addAuthoredChartForms } from './schema/authored-forms.mjs';
import { hoistChartUnion } from './schema/chart-union.mjs';
import { assertRefsResolve, mergeDuplicateDefinition } from './schema/definitions.mjs';
import { normalizeDeprecations } from './schema/deprecations.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..');
const corePath = join(repoRoot, 'packages', 'core');
const schemaDir = join(corePath, 'schema');
const rootsFile = join(corePath, 'src', 'types', 'schema-roots.ts');
const tsconfig = join(corePath, 'tsconfig.json');

/** Schema roots to emit: [output filename, root type name]. */
const ROOTS = [
  ['vizspec.schema.json', 'VizSpecSchema'],
  ['chart.schema.json', 'ChartSpecSchema'],
  ['table.schema.json', 'TableSpecSchema'],
  ['sequence.schema.json', 'SequenceSpecSchema'],
];

/** Require complete bounds for a band and exactly one axis for a reference line. */
function constrainSequenceAnnotations(annotations) {
  for (const annotation of annotations.anyOf) {
    const fields = annotation.properties;
    fields.id.pattern = '\\S';
    if (fields.text) fields.text.pattern = '\\S';
    if (fields.type.const === 'refline') {
      annotation.oneOf = [{ required: ['x'] }, { required: ['y'] }];
    }
    if (fields.type.const === 'range') {
      annotation.anyOf = [{ required: ['x1', 'x2'] }, { required: ['y1', 'y2'] }];
      annotation.dependencies = { x1: ['x2'], x2: ['x1'], y1: ['y2'], y2: ['y1'] };
    }
  }
}

/** Refine shapes that ordinary TypeScript strings, numbers and arrays leave open. */
function constrainSequence(schema) {
  const defs = schema.definitions;
  const step = defs.SequenceStep.properties;
  const intro = defs.SequenceSpec.properties.intro.properties;
  step.id.not = { const: 'intro' };
  defs.SequenceSpec.properties.intro.if = { properties: { style: { const: 'none' } } };
  defs.SequenceSpec.properties.intro.then = { properties: { durationMs: { const: 0 } } };
  defs.SequenceSpec.anyOf = [
    { properties: { steps: { type: 'array', minItems: 1 } } },
    {
      required: ['intro'],
      properties: {
        intro: { type: 'object', properties: { durationMs: { type: 'integer', minimum: 1 } } },
      },
    },
  ];
  const milliseconds = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
  for (const field of [intro.durationMs, step.atMs, step.durationMs]) {
    Object.assign(field, milliseconds);
  }
  for (const field of [step.id, step.name, defs.SequenceReference.properties.ref]) {
    field.pattern = '\\S';
  }
  for (const predicate of [...defs.SequenceFilter.anyOf, ...defs.SequencePoint.anyOf]) {
    const fields = predicate.properties;
    if (!fields) continue; // Point predicates also reference the shared filter union.
    if (fields.field) fields.field.pattern = '\\S';
    if (fields.oneOf) fields.oneOf.minItems = 1;
    if (fields.and) fields.and.minItems = 1;
  }
  constrainSequenceAnnotations(defs.SequenceAnnotation);
  return schema;
}

function generateSchema(rootType) {
  const generator = createGenerator({
    path: rootsFile,
    tsconfig,
    type: rootType,
    // Types are validated by `bun run typecheck`; skip the redundant (slow)
    // type-check pass here.
    skipTypeCheck: true,
    expose: 'export',
    topRef: true,
    jsDoc: 'extended',
    additionalProperties: false,
  });
  const schema = generator.createSchema(rootType);
  normalizeDeprecations(schema);
  if (rootType === 'SequenceSpecSchema') return constrainSequence(schema);
  return shapeChartSchema(schema);
}

/** Folds generic copies, hoists the chart union and adds the authored chart forms. */
function shapeChartSchema(schema) {
  mergeDuplicateDefinition(schema, 'ChartSpec<DataRow>', 'ChartSpec');
  mergeDuplicateDefinition(schema, 'LayerSpec<DataRow>', 'LayerSpec');
  addAuthoredChartForms(schema, hoistChartUnion(schema));
  return schema;
}

/** Stable, human-readable serialization (generator insertion order, 2-space indent). */
function serialize(schema) {
  return `${JSON.stringify(schema, null, 2)}\n`;
}

function main() {
  const check = process.argv.includes('--check');

  if (!existsSync(schemaDir)) {
    if (check) {
      console.error(`Schema directory missing: ${schemaDir}. Run: node scripts/generate-schema.mjs`);
      process.exit(1);
    }
    mkdirSync(schemaDir, { recursive: true });
  }

  let drifted = false;

  for (const [filename, rootType] of ROOTS) {
    const outPath = join(schemaDir, filename);
    const schema = generateSchema(rootType);
    assertRefsResolve(schema, filename);
    const next = serialize(schema);

    if (check) {
      const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
      if (current !== next) {
        drifted = true;
        console.error(
          `Schema drift: ${filename} is out of date. Run: node scripts/generate-schema.mjs`,
        );
      }
    } else {
      writeFileSync(outPath, next);
      const tokens = Math.round(next.length / 4);
      console.log(`Wrote ${filename} (${next.length} bytes, ~${tokens} tokens)`);
    }
  }

  if (check && drifted) process.exit(1);
  if (check) console.log('Schema is up to date.');
}

main();
