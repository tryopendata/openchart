import { isSafeLogoSource, jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { validateThemeRamps } from './theme-ramps';

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Validate theme chrome values and logo data URLs, including nested layer themes. */
export function validateThemeChrome(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  function validate(current: Record<string, unknown>, prefix: string): void {
    if (
      isObject(current.chrome) &&
      current.chrome.logo !== undefined &&
      typeof current.chrome.logo !== 'boolean'
    )
      errors.push({
        code: 'INVALID_VALUE',
        path: `${prefix}/chrome/logo`,
        message: 'chrome.logo must be a boolean.',
        suggestion: 'Use true or false, or omit chrome.logo.',
      });
    const theme = current.theme;
    if (isObject(theme)) {
      validateThemeRamps(theme, `${prefix}/theme`, errors);
      if (theme.logo !== undefined && theme.logo !== null && !isObject(theme.logo))
        errors.push({
          code: 'INVALID_VALUE',
          path: `${prefix}/theme/logo`,
          message: 'theme.logo must be an object or null.',
          suggestion: 'Use a logo object, null, or omit theme.logo.',
        });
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
        const logoPosition = theme.logo.position;
        if (
          logoPosition !== undefined &&
          !['top-left', 'top-right', 'bottom-left', 'bottom-right'].some(
            (position) => position === logoPosition,
          )
        )
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}/theme/logo/position`,
            message:
              'theme.logo.position must be top-left, top-right, bottom-left or bottom-right.',
            suggestion: 'Use top-left, top-right, bottom-left or bottom-right, or omit position.',
          });
        if (
          theme.logo.width !== undefined &&
          (typeof theme.logo.width !== 'number' ||
            !Number.isFinite(theme.logo.width) ||
            theme.logo.width <= 0)
        )
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}/theme/logo/width`,
            message: 'theme.logo.width must be a positive number.',
            suggestion: 'Set theme.logo.width to a finite number greater than zero, or omit it.',
          });
        if (theme.logo.alt !== undefined && typeof theme.logo.alt !== 'string')
          errors.push({
            code: 'INVALID_VALUE',
            path: `${prefix}/theme/logo/alt`,
            message: 'theme.logo.alt must be a string.',
            suggestion: 'Use a string for alt, or omit it.',
          });
      }
      if (isObject(theme.chrome))
        for (const [key, value] of Object.entries(theme.chrome)) {
          if (!isObject(value)) continue;
          for (const field of ['prefix', 'fontFamily']) {
            if (value[field] !== undefined && typeof value[field] !== 'string')
              errors.push({
                code: 'INVALID_VALUE',
                path: `${prefix}${jsonPointer('theme', 'chrome', key, field)}`,
                message: `theme.chrome.${key}.${field} must be a string.`,
                suggestion: `Use a string for ${field}, or omit it.`,
              });
          }
          if (value.textAlign === undefined) continue;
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
