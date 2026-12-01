import { isSafeLogoSource, jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Validate theme chrome values and logo data URLs, including nested layer themes. */
export function validateThemeChrome(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  function validate(current: Record<string, unknown>, prefix: string): void {
    const theme = current.theme;
    if (isObject(theme)) {
      if (isObject(theme.logo)) {
        if (typeof theme.logo.src !== 'string' || !isSafeLogoSource(theme.logo.src))
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}/theme/logo/src`,
            suggestion: 'Use a PNG or SVG data URL, or omit theme.logo.',
            message: 'theme.logo.src must be a data:image/png;base64 or data:image/svg+xml URL.',
          });
        if (
          typeof theme.logo.height !== 'number' ||
          !Number.isFinite(theme.logo.height) ||
          theme.logo.height <= 0
        )
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}/theme/logo/height`,
            suggestion: 'Set theme.logo.height to a finite number greater than zero.',
            message: 'theme.logo.height must be a positive number.',
          });
      }
      if (isObject(theme.chrome))
        for (const [key, value] of Object.entries(theme.chrome)) {
          if (!isObject(value) || value.textAlign === undefined) continue;
          if (
            value.textAlign === 'left' ||
            value.textAlign === 'center' ||
            value.textAlign === 'right'
          )
            continue;
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}${jsonPointer('theme', 'chrome', key, 'textAlign')}`,
            suggestion: 'Use left, center or right, or omit textAlign.',
            message: `theme.chrome.${key}.textAlign must be left, center or right.`,
          });
        }
    }
    if (Array.isArray(current.layer))
      for (const [index, child] of current.layer.entries()) {
        if (isObject(child)) validate(child, `${prefix}${jsonPointer('layer', index)}`);
      }
  }
  validate(spec, '');
}
