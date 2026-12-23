/**
 * Wraps a compact schema in the request field each provider reads it from. Nothing here loads a
 * provider SDK or makes a request.
 */
import type { ValidationError } from '../compiler/types';
import type { GenerationResult, GenerationSchema } from './types';

/** Value of `output_config.format` in an Anthropic Messages request. */
export interface AnthropicFormat {
  type: 'json_schema';
  schema: GenerationSchema;
}

/** Value of `text.format` in an OpenAI Responses request. */
export interface OpenAIFormat {
  type: 'json_schema';
  name: string;
  strict: true;
  schema: GenerationSchema;
}

/** Visit a schema and everything inside it, including its definitions. */
function visit(schema: GenerationSchema, see: (node: GenerationSchema) => void): void {
  see(schema);
  const { properties = {}, $defs = {}, items, anyOf = [] } = schema;
  const children = [...Object.values(properties), ...Object.values($defs), ...anyOf];
  for (const child of items ? [...children, items] : children) visit(child, see);
}

/**
 * Format a schema for Claude's JSON outputs.
 *
 * Rules: https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules
 * and, for Claude 5.5 and earlier,
 * https://platform.claude.com/docs/en/build-with-claude/structured-outputs/earlier-models
 * (read 2026-12-23). The projection has no recursion, optional properties or numeric limits, and
 * stays under the 16 parameters with union types. Those models can also change the
 * capitalization of an enum value, so field names that differ only in case are an error for every
 * model: the schema does not say which one will read it.
 */
export function anthropicFormat(schema: GenerationSchema): GenerationResult<AnthropicFormat> {
  const collisions = new Set<string>();
  visit(schema, ({ enum: values = [] }) => {
    const seen = new Map<string, string>();
    for (const value of values) {
      const other = seen.get(value.toLowerCase());
      if (other !== undefined) collisions.add(`"${other}" and "${value}"`);
      seen.set(value.toLowerCase(), value);
    }
  });
  if (collisions.size === 0) return { ok: true, value: { type: 'json_schema', schema } };
  const errors = [...collisions].map(
    (pair): ValidationError => ({
      code: 'INVALID_VALUE',
      path: '/fields',
      message: `Fields ${pair} differ only in capitalization, which Claude 5.5 and earlier models do not always keep.`,
      suggestion: 'Rename one of the columns before building the schema.',
    }),
  );
  return { ok: false, errors };
}

/**
 * Format a schema for OpenAI's Structured Outputs in the Responses API.
 *
 * Rules: https://developers.openai.com/api/docs/guides/structured-outputs#supported-schemas
 * (read 2026-12-23). Every property is required and every object closed, as strict mode needs.
 * The size limits are 1,000 enum values in a schema, 120,000 characters across property names,
 * definition names and enum values, and 15,000 characters in one enum of more than 250 values.
 */
export function openAIFormat(schema: GenerationSchema): GenerationResult<OpenAIFormat> {
  const errors: ValidationError[] = [];
  const over = (what: string, count: number, limit: number) => {
    if (count <= limit) return;
    errors.push({
      code: 'INVALID_VALUE',
      path: '/fields',
      message: `The schema has ${count} ${what}; OpenAI accepts ${limit}.`,
      suggestion: 'Offer the model fewer fields.',
    });
  };
  const length = (names: string[]) => names.reduce((sum, name) => sum + [...name].length, 0);
  let values = 0;
  let characters = 0;
  let longest = 0;
  visit(schema, ({ enum: words = [], properties = {}, $defs = {} }) => {
    values += words.length;
    characters += length([...words, ...Object.keys(properties), ...Object.keys($defs)]);
    if (words.length > 250) longest = Math.max(longest, length(words));
  });
  over('enum values', values, 1000);
  over('characters in names and enum values', characters, 120_000);
  over('characters in one list of field names', longest, 15_000);
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, value: { type: 'json_schema', name: 'chart', strict: true, schema } };
}
