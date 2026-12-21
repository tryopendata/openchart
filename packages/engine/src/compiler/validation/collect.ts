/** Shared error ordering and common-field checks for every compiler entry. */
import { isRaceSpec, jsonPointer, MARK_TYPES } from '@opendata-ai/openchart-core';
import { describeValue } from '../authored/issues';
import { collectMarkOptionErrors } from '../mark-options';
import { collectRemovedSpecErrors } from '../removed-spec-fields';
import type { SpecFamily } from '../spec-family';
import type { ValidationError } from '../types';
import { validateChromeLinks } from './chrome-links';
import { validateColorValues } from './color-values';
import { validateAnimation, validateFieldMetadata, validateGraphAnimation } from './common-fields';
import { validateImageCellUrls } from './image-urls';
import { validateLocale } from './locale';
import { validateThemeChrome } from './theme-chrome';
import { validateThemeSources } from './theme-sources';

function validateAnnotationLayout(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  prefix = '',
): void {
  const responsive = spec.responsive as Record<string, unknown> | undefined;
  const limit =
    responsive && typeof responsive === 'object' ? responsive.compactAnnotationLimit : undefined;
  if (limit != null && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 0)) {
    errors.push({
      code: 'INVALID_VALUE',
      path: `${prefix}/responsive/compactAnnotationLimit`,
      message: 'compactAnnotationLimit must be a nonnegative integer or null',
      suggestion: 'Use null for unlimited inline annotations.',
    });
  }
  if (Array.isArray(spec.annotations)) {
    for (const [index, annotation] of spec.annotations.entries()) {
      if (
        spec.type !== 'barlist' &&
        annotation?.type === 'refline' &&
        (annotation.x !== undefined) === (annotation.y !== undefined)
      ) {
        errors.push({
          code: 'INVALID_VALUE',
          path: prefix + jsonPointer('annotations', index),
          message: 'A reference line needs a position on a single axis.',
          suggestion: 'Specify exactly one of x or y, for example { type: "refline", y: 0 }.',
        });
      }
      for (const field of ['maxWidth', 'subtitleFontSize'] as const) {
        const value = annotation?.[field];
        if (value === undefined || (field === 'maxWidth' && value === null)) continue;
        if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}${jsonPointer('annotations', index, field)}`,
            message: `${field} must be a positive finite number`,
            suggestion:
              field === 'maxWidth'
                ? 'Use null for unlimited width.'
                : 'Omit subtitleFontSize to use the default ratio.',
          });
      }
      if (
        annotation?.labelPlacement !== undefined &&
        !['auto', 'start', 'end', 'outside'].includes(annotation.labelPlacement)
      )
        errors.push({
          code: 'INVALID_VALUE',
          path: `${prefix}${jsonPointer('annotations', index, 'labelPlacement')}`,
          message: 'Unknown reference label placement',
          suggestion: 'Use auto, start, end or outside.',
        });
      const bend = annotation?.connector?.bend;
      if (
        bend !== undefined &&
        (typeof bend !== 'number' || !Number.isFinite(bend) || bend < -1 || bend > 1)
      ) {
        errors.push({
          code: 'INVALID_VALUE',
          path: `${prefix}${jsonPointer('annotations', index, 'connector', 'bend')}`,
          message: 'Connector bend must be a finite number between -1 and 1',
          suggestion: 'Omit bend for the automatic curve, or use a number in [-1, 1].',
        });
      }
    }
  }

  if (isSpecObject(spec.overrides)) {
    for (const [key, override] of Object.entries(spec.overrides)) {
      if (isSpecObject(override) && Array.isArray(override.annotations))
        validateAnnotationLayout(
          { annotations: override.annotations },
          errors,
          prefix + jsonPointer('overrides', key),
        );
    }
  }
  if (Array.isArray(spec.layer))
    for (const [index, child] of spec.layer.entries()) {
      if (child && typeof child === 'object' && !Array.isArray(child))
        validateAnnotationLayout(child, errors, `${prefix}/layer/${index}`);
    }
}

export function isSpecObject(spec: unknown): spec is Record<string, unknown> {
  return !!spec && typeof spec === 'object' && !Array.isArray(spec);
}

export function nonObjectSpecError(): ValidationError {
  return {
    message: 'Spec error: spec must be a non-null object',
    path: '',
    code: 'INVALID_TYPE',
    suggestion:
      'Pass a spec object with at least a "mark" field for charts, e.g. { mark: "line", data: [...], encoding: {...} }',
  };
}

/** One line per error, prefixed with its JSON Pointer unless the message already names it. */
export function invalidSpecError(errors: readonly ValidationError[], message?: string): Error {
  const details = errors
    .map((e) => (e.path && !e.message.includes(e.path) ? `${e.path}: ${e.message}` : e.message))
    .join('\n');
  // Keep errors non-enumerable, like Error.message. Reporters should opt in
  // to reading authored values instead of serializing them by default.
  return Object.defineProperties(new Error(message ?? `Invalid spec:\n${details}`), {
    code: { value: 'INVALID_SPEC' },
    errors: { value: errors },
  });
}

export function validateCommonSpecFields(
  obj: Record<string, unknown>,
  errors: ValidationError[],
): void {
  errors.push(...collectRemovedSpecErrors(obj));
  validateAnnotationLayout(obj, errors);
  validateChromeLinks(obj, errors);
  validateColorValues(obj, errors);
  validateImageCellUrls(obj, errors);
  validateThemeChrome(obj, errors);
  validateLocale(obj, errors);
  validateFieldMetadata(obj, errors);
  if (obj.chrome !== undefined) {
    const chrome = obj.chrome;
    if (!chrome || typeof chrome !== 'object' || Array.isArray(chrome)) {
      errors.push({
        path: '/chrome',
        code: 'INVALID_TYPE',
        message: 'Chrome must be an object of text elements.',
        suggestion: 'Use string text or a text object with a string text property.',
      });
    } else {
      for (const key of ['title', 'subtitle', 'source', 'footer', 'byline', 'eyebrow']) {
        const value = (chrome as Record<string, unknown>)[key];
        if (value === undefined) continue;
        if (
          typeof value !== 'string' &&
          (!value ||
            typeof value !== 'object' ||
            Array.isArray(value) ||
            typeof (value as Record<string, unknown>).text !== 'string')
        ) {
          errors.push({
            path: jsonPointer('chrome', key),
            code: 'INVALID_TYPE',
            message: `${key} must be text or an object with a string text property.`,
            suggestion: 'Preserve authored styling in the object and provide text as a string.',
          });
        }
      }
    }
  }
}

export function validateSpecAnimation(
  obj: Record<string, unknown>,
  errors: ValidationError[],
  isGraph: boolean,
): void {
  // Graph's animation spec has camera/hover behaviors and no maxMarks or presets.
  if (isGraph) {
    validateGraphAnimation(obj, errors);
  } else {
    validateAnimation(obj, errors);
  }
}

/**
 * The error for a spec object that names no family: a composition operator
 * OpenChart deliberately leaves out, or a spec with no mark, layer or type.
 */
function unsupportedShapeError(obj: Record<string, unknown>): ValidationError {
  if ('hconcat' in obj || 'vconcat' in obj) {
    const key = 'hconcat' in obj ? 'hconcat' : 'vconcat';
    return {
      message: `Spec error: "${key}" composition is not supported`,
      path: jsonPointer(key),
      code: 'INVALID_VALUE',
      suggestion:
        'Render each chart in its own container instead. For small multiples of the same chart, use the facet encoding channel: encoding.facet = { field, type }',
    };
  }
  if ('facet' in obj && 'spec' in obj) {
    return {
      message: 'Spec error: the top-level "facet" operator is not supported',
      path: '/facet',
      code: 'INVALID_VALUE',
      suggestion:
        'Use the facet encoding channel on a regular chart spec instead: encoding.facet = { field: "category", type: "nominal" }',
    };
  }
  if (obj.type !== undefined) {
    return {
      message: `Spec error: type ${describeValue(obj.type)} is not a spec type`,
      path: '/type',
      code: 'INVALID_VALUE',
      suggestion:
        'Use type "table", "graph", "sankey", "tilemap", "map", "barlist" or "race". Charts take no type: set mark (e.g. mark: "bar") or a layer array.',
    };
  }
  return {
    message:
      'Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
    path: '/mark',
    code: 'MISSING_FIELD',
    suggestion: `Add a "mark" field for charts (e.g. mark: "bar"), a "layer" array for layered charts, or a "type" field (type: "table", type: "graph", type: "sankey", type: "tilemap", type: "map", type: "barlist", or type: "race"). Valid mark types: ${[...MARK_TYPES].join(', ')}`,
  };
}

/**
 * Validate one family's own fields. Returning an error stops validation and
 * replaces every other shape error.
 */
export type SpecBodyValidator = (
  spec: Record<string, unknown>,
  errors: ValidationError[],
) => ValidationError | undefined;

/**
 * Every check validateSpec runs on a spec object of a known family, in its
 * order: common fields, the family's body, animation, then mark options. Each
 * compile path passes its own body validator, so a bundle carries only the
 * validators it names.
 */
export function collectSpecErrors(
  spec: Record<string, unknown>,
  family: string,
  validateBody: SpecBodyValidator,
): ValidationError[] {
  return [...collectShapeErrors(spec, family, validateBody), ...collectSpecMarkOptionErrors(spec)];
}

/**
 * validateSpec's checks for a spec object that may name no family, which gets
 * the unsupported-shape error. Typed compilers check their discriminator
 * first and call collectSpecErrors, so they never carry that error's text.
 */
export function collectAuthoredSpecErrors(
  spec: Record<string, unknown>,
  family: SpecFamily | undefined,
  validateBody: SpecBodyValidator,
): ValidationError[] {
  if (family === undefined) {
    return [unsupportedShapeError(spec), ...collectSpecMarkOptionErrors(spec)];
  }
  return collectSpecErrors(spec, family, validateBody);
}

function collectShapeErrors(
  spec: Record<string, unknown>,
  family: string,
  validateBody: SpecBodyValidator,
): ValidationError[] {
  const errors: ValidationError[] = [];
  validateCommonSpecFields(spec, errors);
  const stop = validateBody(spec, errors);
  if (stop) return [stop];
  validateThemeSources(spec, errors);
  validateSpecAnimation(spec, errors, family === 'graph');
  return errors;
}

export function collectSpecMarkOptionErrors(spec: unknown): ValidationError[] {
  return isRaceSpec(spec) ? [] : collectMarkOptionErrors(spec);
}
