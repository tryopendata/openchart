/** Checks a model's output against the compact schema, so the schema is the only copy of its rules. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../compiler/types';
import type { GenerationSchema } from './types';

type Defs = Record<string, GenerationSchema>;

const kindOf = (value: unknown): string => {
  if (value === null) return 'null';
  return Array.isArray(value) ? 'array' : typeof value;
};

/**
 * The enum member a value names. Claude 5.5 and earlier can change the capitalization of an enum
 * value (platform.claude.com/docs/en/build-with-claude/structured-outputs/earlier-models), so a
 * value that differs only in case from one member counts as that member.
 */
function member(values: string[], value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  if (values.includes(value)) return value;
  const matches = values.filter((name) => name.toLowerCase() === value.toLowerCase());
  return matches.length === 1 ? matches[0] : undefined;
}

function notAllowed(value: unknown, values: string[], path: string): ValidationError {
  return {
    code: 'INVALID_VALUE',
    path,
    message: `${JSON.stringify(value) ?? 'undefined'} is not one of the allowed values.`,
    suggestion: `Use one of: ${values.join(', ')}.`,
  };
}

function wrongType(value: unknown, expected: string[], path: string): ValidationError {
  return {
    code: 'INVALID_TYPE',
    path,
    message: `Expected ${expected.join(' or ')}, found ${kindOf(value)}.`,
    suggestion:
      path === '' && typeof value === 'string'
        ? 'Parse the response text with JSON.parse first.'
        : `Write a value of type ${expected.join(' or ')}.`,
  };
}

/** The branch whose first property names the value, or undefined after reporting why there is none. */
function branchFor(
  branches: GenerationSchema[],
  value: unknown,
  path: string,
  errors: ValidationError[],
): GenerationSchema | undefined {
  if (kindOf(value) !== 'object') {
    errors.push(wrongType(value, ['object'], path));
    return undefined;
  }
  const [tag] = Object.keys(branches[0].properties ?? {});
  const words = (branch: GenerationSchema) => branch.properties?.[tag].enum ?? [];
  const named = member(branches.flatMap(words), (value as Record<string, unknown>)[tag]);
  if (named !== undefined) return branches.find((branch) => words(branch).includes(named));
  errors.push(
    notAllowed(
      (value as Record<string, unknown>)[tag],
      branches.flatMap(words),
      path + jsonPointer(tag),
    ),
  );
  return undefined;
}

function readObject(
  schema: GenerationSchema,
  value: Record<string, unknown>,
  defs: Defs,
  path: string,
  errors: ValidationError[],
): Record<string, unknown> {
  const properties = schema.properties ?? {};
  for (const key of Object.keys(value)) {
    if (Object.hasOwn(properties, key)) continue;
    errors.push({
      code: 'INVALID_VALUE',
      path: path + jsonPointer(key),
      message: `"${key}" is not part of the compact schema here.`,
      suggestion: `Remove it. The keys are ${Object.keys(properties).join(', ')}.`,
    });
  }
  const read: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(properties)) {
    const childPath = path + jsonPointer(key);
    if (Object.hasOwn(value, key)) {
      read[key] = readOutput(child, value[key], defs, childPath, errors);
      continue;
    }
    errors.push({
      code: 'MISSING_FIELD',
      path: childPath,
      message: `"${key}" is missing.`,
      suggestion: 'Write every key of the compact schema, including the ones set to a default.',
    });
  }
  return read;
}

/**
 * Read a value by its schema, reporting every mismatch in `errors`. The result is only
 * meaningful when nothing was reported; enum values come back with the schema's capitalization.
 */
export function readOutput(
  schema: GenerationSchema,
  value: unknown,
  defs: Defs,
  path: string,
  errors: ValidationError[],
): unknown {
  if (schema.$ref) {
    return readOutput(defs[schema.$ref.slice('#/$defs/'.length)], value, defs, path, errors);
  }
  if (schema.anyOf) {
    const branch = branchFor(schema.anyOf, value, path, errors);
    return branch && readOutput(branch, value, defs, path, errors);
  }
  if (schema.enum) {
    const named = member(schema.enum, value);
    if (named === undefined) errors.push(notAllowed(value, schema.enum, path));
    return named;
  }
  const types = [schema.type ?? []].flat();
  if (!types.includes(kindOf(value))) {
    errors.push(wrongType(value, types, path));
    return undefined;
  }
  if (schema.properties) {
    return readObject(schema, value as Record<string, unknown>, defs, path, errors);
  }
  const { items } = schema;
  if (!items) return value;
  return (value as unknown[]).map((item, index) =>
    readOutput(items, item, defs, `${path}/${index}`, errors),
  );
}
