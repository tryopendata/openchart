/**
 * Runtime spec validation.
 *
 * TypeScript catches compile-time errors for specs written in code.
 * This module catches runtime errors for specs coming from JSON, APIs,
 * or Claude-generated output where the TypeScript compiler can't help.
 *
 * Every error includes a machine-readable code and an actionable suggestion
 * so consumers (and LLMs) can fix issues programmatically.
 */
import { isRaceSpec, jsonPointer, MARK_TYPES, type VizSpec } from '@opendata-ai/openchart-core';
import { collectMarkOptionErrors } from './mark-options';
import { collectRemovedSpecErrors } from './removed-spec-fields';
import { type SpecFamily, specFamily, type TypedSpecFamily } from './spec-family';
import type { ValidationError, ValidationResult } from './types';
import { validateBarListSpec } from './validation/barlist';
import { validateChartFamilySpec } from './validation/chart-family';
import { validateChromeLinks } from './validation/chrome-links';
import { validateColorValues } from './validation/color-values';
import {
  validateAnimation,
  validateFieldMetadata,
  validateGraphAnimation,
} from './validation/common-fields';
import { validateGeoMapSpec } from './validation/geo-map';
import { validateGraphSpec } from './validation/graph';
import { validateImageCellUrls } from './validation/image-urls';
import { validateLocale } from './validation/locale';
import { validateRaceSpec } from './validation/race';
import { validateSankeySpec } from './validation/sankey';
import { validateTableSpec } from './validation/table';
import { validateThemeChrome } from './validation/theme-chrome';
import { validateTileMapSpec } from './validation/tilemap';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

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
export function invalidSpecError(errors: readonly ValidationError[]): Error {
  const details = errors
    .map((e) => (e.path && !e.message.includes(e.path) ? `${e.path}: ${e.message}` : e.message))
    .join('\n');
  return new Error(`Invalid spec:\n${details}`);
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
  validateSpecAnimation(spec, errors, family === 'graph');
  return errors;
}

function validateTypedSpecBody(
  family: TypedSpecFamily,
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  switch (family) {
    case 'table':
      validateTableSpec(spec, errors);
      break;
    case 'graph':
      validateGraphSpec(spec, errors);
      break;
    case 'sankey':
      validateSankeySpec(spec, errors);
      break;
    case 'tilemap':
      validateTileMapSpec(spec, errors);
      break;
    case 'map':
      validateGeoMapSpec(spec, errors);
      break;
    case 'barlist':
      validateBarListSpec(spec, errors);
      break;
    case 'race':
      validateRaceSpec(spec, errors);
      break;
  }
}

export function collectSpecMarkOptionErrors(spec: unknown): ValidationError[] {
  return isRaceSpec(spec) ? [] : collectMarkOptionErrors(spec);
}

/**
 * Validate a spec at runtime, dispatching on its family. Checks structure,
 * required fields, encoding rules, data shape and field type compatibility,
 * and authored mark contracts before any sugar transformation.
 */
export function validateSpec(spec: unknown): ValidationResult {
  if (!isSpecObject(spec)) {
    return { valid: false, errors: [nonObjectSpecError()], normalized: null };
  }
  const family = specFamily(spec);
  const errors = collectAuthoredSpecErrors(spec, family, (obj, bodyErrors) => {
    if (family === 'chart' || family === 'layer') {
      return validateChartFamilySpec(obj, family, bodyErrors);
    }
    validateTypedSpecBody(family as TypedSpecFamily, obj, bodyErrors);
    return undefined;
  });
  return errors.length
    ? { valid: false, errors, normalized: null }
    : { valid: true, errors: [], normalized: spec as unknown as VizSpec };
}
