/**
 * Rejects spec color strings and theme font stacks that could inject CSS or
 * fetch a resource once a renderer writes them into a style or paint.
 *
 * The check is a denylist rather than a color parser so modern CSS colors
 * (`oklch()`, `color-mix()`, `var()`) keep validating. The fields come from the
 * structural walk paint normalization also uses, so `data` rows are never read.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { containsCssInjection } from '../../paint/css-text';
import { type PaintPath, visitPaintFields } from '../../paint/fields';
import type { ValidationError } from '../types';

/** How an unsafe value is described, per kind of field. */
interface CssTextRule {
  reason: string;
  suggestion: string;
}

const COLOR_RULE: CssTextRule = {
  reason: 'colors may not contain CSS declarations or resource references',
  suggestion: 'Use a color such as "#1b7fa3", "rgb(27 127 163)" or a named color.',
};

const FONT_RULE: CssTextRule = {
  reason: 'font stacks may not contain CSS declarations or resource references',
  suggestion: 'Use a font stack such as "Inter, system-ui, sans-serif".',
};

const PREVIEW_LENGTH = 40;

/** Dotted field name for messages, e.g. `theme.colors.categorical[0]`. */
function fieldLabel(path: PaintPath): string {
  return path
    .map((segment, index) => {
      if (typeof segment === 'number') return `[${segment}]`;
      return index === 0 ? segment : `.${segment}`;
    })
    .join('');
}

/** Report `value` at `path` when it is a non-empty string the denylist rejects. */
function checkCssText(
  value: unknown,
  path: PaintPath,
  errors: ValidationError[],
  rule: CssTextRule,
): void {
  if (typeof value !== 'string' || value === '' || !containsCssInjection(value)) return;
  const preview = value.length > PREVIEW_LENGTH ? `${value.slice(0, PREVIEW_LENGTH)}...` : value;
  errors.push({
    code: 'INVALID_VALUE',
    path: jsonPointer(...path),
    message: `${fieldLabel(path)} ${JSON.stringify(preview)} is not allowed: ${rule.reason}.`,
    suggestion: rule.suggestion,
  });
}

/**
 * Report every spec color (and theme font stack) that could inject CSS or
 * fetch a resource, as an `INVALID_VALUE` error at its JSON Pointer.
 *
 * Covers every field `visitPaintFields` walks. Non-string and empty values are
 * left to the type checks.
 */
export function validateColorValues(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  visitPaintFields(spec, (value, path, _themeAt, kind) =>
    checkCssText(value, path, errors, kind ? FONT_RULE : COLOR_RULE),
  );
}
