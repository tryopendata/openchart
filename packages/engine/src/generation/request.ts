/** Checks the host's request before a schema is built from it. */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { isRecord } from '../compiler/authored/rule';
import type { ValidationError } from '../compiler/types';
import type { GenerationRequest } from './types';
import { FIELD_TYPES, MARKS } from './vocabulary';

/** Report each key of `value` that the request format has no meaning for. */
function unknownKeys(
  value: Record<string, unknown>,
  known: string[],
  path: string,
  errors: ValidationError[],
): void {
  for (const key of Object.keys(value)) {
    if (known.includes(key)) continue;
    errors.push({
      code: 'INVALID_VALUE',
      path: path + jsonPointer(key),
      message: `The compact schema has no "${key}" option.`,
      suggestion: `Use ${known.join(' and ')} only. For anything else, build the chart in the host or give the model the full chart schema.`,
    });
  }
}

function checkFields(fields: unknown, errors: ValidationError[]): void {
  if (!Array.isArray(fields) || fields.length === 0) {
    errors.push({
      code: 'MISSING_FIELD',
      path: '/fields',
      message: 'A compact schema needs at least one field.',
      suggestion: 'List the columns the model may use: [{ name: "region", type: "nominal" }].',
    });
    return;
  }
  const seen = new Set<string>();
  fields.forEach((field, index) => {
    const path = `/fields/${index}`;
    if (!isRecord(field) || typeof field.name !== 'string' || field.name.trim() === '') {
      errors.push({
        code: 'INVALID_TYPE',
        path,
        message: 'A field needs a non-empty name.',
        suggestion: 'Write { name: "region", type: "nominal" }.',
      });
      return;
    }
    unknownKeys(field, ['name', 'type'], path, errors);
    if (field.name === '__proto__') {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${path}/name`,
        message:
          'A field cannot be named "__proto__", because JavaScript objects reserve that key.',
        suggestion: 'Rename the column in the rows and in the request.',
      });
    }
    if (!(FIELD_TYPES as readonly unknown[]).includes(field.type)) {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${path}/type`,
        message: `Field "${field.name}" has type ${JSON.stringify(field.type)}.`,
        suggestion: `Use one of ${FIELD_TYPES.join(', ')}.`,
      });
    }
    if (seen.has(field.name)) {
      errors.push({
        code: 'INVALID_VALUE',
        path: `${path}/name`,
        message: `Field "${field.name}" is listed twice.`,
        suggestion: 'List each column once, with one type.',
      });
    }
    seen.add(field.name);
  });
}

function checkMarks(marks: unknown, errors: ValidationError[]): void {
  if (!Array.isArray(marks) || marks.length === 0) {
    errors.push({
      code: 'MISSING_FIELD',
      path: '/marks',
      message: 'A compact schema needs at least one mark.',
      suggestion: `List the marks to allow: ${JSON.stringify(MARKS)}.`,
    });
    return;
  }
  marks.forEach((mark, index) => {
    const known = (MARKS as readonly unknown[]).includes(mark);
    if (known && marks.indexOf(mark) === index) return;
    errors.push({
      code: 'INVALID_VALUE',
      path: `/marks/${index}`,
      message: known
        ? `Mark "${mark}" is listed twice.`
        : `The compact schema cannot describe ${JSON.stringify(mark)}.`,
      suggestion: known
        ? 'List each mark once.'
        : `Use ${MARKS.join(' or ')}. For other marks and compositions such as layer, use the full chart schema.`,
    });
  });
}

/** Every problem with a request, or an empty list. */
export function checkRequest(request: GenerationRequest): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!isRecord(request)) {
    errors.push({
      code: 'INVALID_TYPE',
      path: '',
      message: 'A generation request must be an object.',
      suggestion: 'Pass { fields: [{ name: "region", type: "nominal" }], marks: ["bar"] }.',
    });
    return errors;
  }
  unknownKeys(request, ['fields', 'marks'], '', errors);
  checkFields(request.fields, errors);
  checkMarks(request.marks, errors);
  return errors;
}
