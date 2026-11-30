import { isSafeLink, jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

/** Validate authored chrome links, including links on nested layer specs. */
export function validateChromeLinks(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  prefix = '',
): void {
  const chrome = spec.chrome;
  if (chrome && typeof chrome === 'object' && !Array.isArray(chrome)) {
    for (const [key, value] of Object.entries(chrome)) {
      if (!value || typeof value !== 'object' || !('href' in value)) continue;
      if (value.href === undefined) continue;
      if (typeof value.href === 'string' && isSafeLink(value.href)) continue;
      errors.push({
        code: 'INVALID_VALUE',
        path: `${prefix}${jsonPointer('chrome', key, 'href')}`,
        message: `chrome.${key}.href must be an http, https or mailto link.`,
        suggestion: 'Use an absolute http, https or mailto URL, or omit href.',
      });
    }
  }
  if (Array.isArray(spec.layer)) {
    for (const [index, child] of spec.layer.entries()) {
      if (child && typeof child === 'object' && !Array.isArray(child))
        validateChromeLinks(child, errors, `${prefix}${jsonPointer('layer', index)}`);
    }
  }
}
