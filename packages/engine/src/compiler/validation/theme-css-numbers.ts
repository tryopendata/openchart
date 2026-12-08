/**
 * Rejects theme sizes and weights that are not finite numbers. The vanilla
 * theme style block pastes them into CSS text (`--oc-title-size: <n>px`), so a
 * string there could close the rule and add its own.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

type SpecPath = readonly (string | number)[];

const CHROME_ELEMENTS = ['title', 'subtitle', 'source', 'eyebrow'] as const;
const CHROME_NUMBERS = ['fontSize', 'fontWeight'] as const;
const SPACING_NUMBERS = ['padding', 'chromeGap'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Report `value` at `path` when it is present and not a finite number. */
function checkNumber(value: unknown, path: SpecPath, errors: ValidationError[]): void {
  if (value === undefined || (typeof value === 'number' && Number.isFinite(value))) return;
  errors.push({
    code: 'INVALID_VALUE',
    path: jsonPointer(...path),
    message: `${path.join('.')} must be a finite number.`,
    suggestion: 'Use a number of pixels (or a numeric font weight such as 600).',
  });
}

/**
 * Report every theme value the CSS style block writes as a number
 * (`borderRadius`, chrome font sizes and weights, `fonts.sizes.*`,
 * `spacing.padding` and `spacing.chromeGap`) that is not a finite number.
 */
export function checkThemeCssNumbers(
  theme: Record<string, unknown>,
  path: SpecPath,
  errors: ValidationError[],
): void {
  checkNumber(theme.borderRadius, [...path, 'borderRadius'], errors);
  if (isRecord(theme.chrome)) {
    for (const element of CHROME_ELEMENTS) {
      const style = theme.chrome[element];
      if (!isRecord(style)) continue;
      for (const key of CHROME_NUMBERS)
        checkNumber(style[key], [...path, 'chrome', element, key], errors);
    }
  }
  const sizes = isRecord(theme.fonts) ? theme.fonts.sizes : undefined;
  if (isRecord(sizes)) {
    for (const [key, value] of Object.entries(sizes))
      checkNumber(value, [...path, 'fonts', 'sizes', key], errors);
  }
  if (isRecord(theme.spacing)) {
    for (const key of SPACING_NUMBERS)
      checkNumber(theme.spacing[key], [...path, 'spacing', key], errors);
  }
}
