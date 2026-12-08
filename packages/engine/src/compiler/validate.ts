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
import type { ValidationError, ValidationResult } from './types';
import { validateBarListSpec } from './validation/barlist';
import { validateChartSpec } from './validation/chart';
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
import { validateLayerSpec } from './validation/layer';
import { validateLocale } from './validation/locale';
import { validateRaceSpec } from './validation/race';
import { validateSankeySpec } from './validation/sankey';
import { validateTableSpec } from './validation/table';
import { validateThemeChrome } from './validation/theme-chrome';
import { validateTileMapSpec } from './validation/tilemap';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validate a spec at runtime.
 *
 * Checks structure, required fields, encoding rules, data shape, and
 * field type compatibility. Returns structured errors with machine-readable
 * codes and actionable suggestions for each problem found.
 */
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

function validateSpecShape(spec: unknown): ValidationResult {
  const obj = spec;
  if (!isSpecObject(obj)) {
    return { valid: false, errors: [nonObjectSpecError()], normalized: null };
  }

  const errors: ValidationError[] = [];
  validateCommonSpecFields(obj, errors);

  // Determine spec type via structural discrimination:
  // - Layer specs have a 'layer' array
  // - Chart specs have a 'mark' field (string or object with type property)
  // - Table specs have type: 'table'
  // - Graph specs have type: 'graph'
  // - Sankey specs have type: 'sankey'
  // - TileMap specs have type: 'tilemap'
  // - Race specs have type: 'race'
  const hasLayer = 'layer' in obj && Array.isArray(obj.layer);
  const hasMark = 'mark' in obj;
  const isTable = obj.type === 'table';
  const isGraph = obj.type === 'graph';
  const isSankey = obj.type === 'sankey';
  const isTileMap = obj.type === 'tilemap';
  const isMap = obj.type === 'map';
  const isBarList = obj.type === 'barlist';
  const isRace = obj.type === 'race';
  const isLayer =
    hasLayer && !isTable && !isGraph && !isSankey && !isTileMap && !isMap && !isBarList && !isRace;
  const isChart =
    hasMark &&
    !hasLayer &&
    !isTable &&
    !isGraph &&
    !isSankey &&
    !isTileMap &&
    !isMap &&
    !isBarList &&
    !isRace;

  if (
    !isChart &&
    !isTable &&
    !isGraph &&
    !isSankey &&
    !isTileMap &&
    !isMap &&
    !isBarList &&
    !isRace &&
    !isLayer
  ) {
    // Near-misses for VL composition operators that are unsupported by decision
    if ('hconcat' in obj || 'vconcat' in obj) {
      const key = 'hconcat' in obj ? 'hconcat' : 'vconcat';
      return {
        valid: false,
        errors: [
          {
            message: `Spec error: "${key}" composition is not supported`,
            path: jsonPointer(key),
            code: 'INVALID_VALUE',
            suggestion:
              'Render each chart in its own container instead. For small multiples of the same chart, use the facet encoding channel: encoding.facet = { field, type }',
          },
        ],
        normalized: null,
      };
    }
    if ('facet' in obj && 'spec' in obj) {
      return {
        valid: false,
        errors: [
          {
            message: 'Spec error: the top-level "facet" operator is not supported',
            path: '/facet',
            code: 'INVALID_VALUE',
            suggestion:
              'Use the facet encoding channel on a regular chart spec instead: encoding.facet = { field: "category", type: "nominal" }',
          },
        ],
        normalized: null,
      };
    }
    return {
      valid: false,
      errors: [
        {
          message:
            'Spec error: spec must have a "mark" field for charts, a "layer" array for layered charts, or a "type" field for tables/graphs/sankey/tilemap/map/barlist/race',
          path: '/mark',
          code: 'MISSING_FIELD',
          suggestion: `Add a "mark" field for charts (e.g. mark: "bar"), a "layer" array for layered charts, or a "type" field (type: "table", type: "graph", type: "sankey", type: "tilemap", type: "map", type: "barlist", or type: "race"). Valid mark types: ${[...MARK_TYPES].join(', ')}`,
        },
      ],
      normalized: null,
    };
  }

  // For layer specs, validate each child layer recursively
  if (isLayer) {
    validateLayerSpec(obj, errors);
  }

  // For chart specs, validate the mark field
  if (isChart) {
    const mark = obj.mark;
    let markValue: string | undefined;

    if (typeof mark === 'string') {
      markValue = mark;
    } else if (mark && typeof mark === 'object' && !Array.isArray(mark)) {
      markValue = (mark as Record<string, unknown>).type as string | undefined;
    }

    if (!markValue || !MARK_TYPES.has(markValue)) {
      return {
        valid: false,
        errors: [
          {
            message: `Spec error: "${markValue ?? String(mark)}" is not a valid mark type. Valid mark types: ${[...MARK_TYPES].join(', ')}`,
            path: '/mark',
            code: 'INVALID_VALUE',
            suggestion: `Change mark to one of: ${[...MARK_TYPES].join(', ')}`,
          },
        ],
        normalized: null,
      };
    }

    validateChartSpec(obj, errors);
  } else if (isTable) {
    validateTableSpec(obj, errors);
  } else if (isGraph) {
    validateGraphSpec(obj, errors);
  } else if (isSankey) {
    validateSankeySpec(obj, errors);
  } else if (isTileMap) {
    validateTileMapSpec(obj, errors);
  } else if (isMap) {
    validateGeoMapSpec(obj, errors);
  } else if (isBarList) {
    validateBarListSpec(obj, errors);
  } else if (isRace) {
    validateRaceSpec(obj, errors);
  }

  validateSpecAnimation(obj, errors, isGraph);

  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: [],
    normalized: spec as VizSpec,
  };
}

export function collectSpecMarkOptionErrors(spec: unknown): ValidationError[] {
  return isRaceSpec(spec) ? [] : collectMarkOptionErrors(spec);
}

/** Validate authored mark contracts before any sugar transformation. */
export function validateSpec(spec: unknown): ValidationResult {
  const result = validateSpecShape(spec);
  const errors = collectSpecMarkOptionErrors(spec);
  return errors.length
    ? { ...result, valid: false, errors: [...result.errors, ...errors], normalized: null }
    : result;
}
