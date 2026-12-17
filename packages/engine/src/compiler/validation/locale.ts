import { jsonPointer, matchLocale, SUPPORTED_LOCALES } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

const INVALID_LOCALE_TYPE = '[INVALID_LOCALE_TYPE]';
const LOCALE_WARNING_PREFIX = 'locale "';

/** Identify messages emitted by localeWarnings. */
export function isLocaleWarning(message: string): boolean {
  return message.startsWith(LOCALE_WARNING_PREFIX) || message.startsWith(INVALID_LOCALE_TYPE);
}

/** Reject non-string authored locale values; unsupported strings remain warnings. */
export function validateLocale(spec: Record<string, unknown>, errors: ValidationError[]): void {
  const validate = (locale: unknown, path: string) => {
    if (locale !== undefined && typeof locale !== 'string')
      errors.push({
        path,
        code: 'INVALID_TYPE',
        message: 'locale must be a string such as "de-DE"',
        suggestion: 'Use a string such as "de-DE".',
      });
  };
  const validateSpecLocales = (current: Record<string, unknown>, prefix: string) => {
    validate(current.locale, `${prefix}/locale`);
    const theme = current.theme;
    if (theme && typeof theme === 'object' && 'locale' in theme)
      validate(theme.locale, `${prefix}/theme/locale`);
    if (Array.isArray(current.layer))
      for (const [index, child] of current.layer.entries())
        if (child && typeof child === 'object' && !Array.isArray(child))
          validateSpecLocales(
            child as Record<string, unknown>,
            `${prefix}${jsonPointer('layer', index)}`,
          );
  };
  validateSpecLocales(spec, '');
}

/** Warn about unsupported effective locale tags; formatting falls back to en-US. */
export function localeWarnings(locale: unknown, fallback = 'en-US'): string[] {
  if (locale === undefined) return [];
  if (typeof locale !== 'string') {
    const received =
      locale === null
        ? 'null'
        : typeof locale === 'object'
          ? 'an object'
          : typeof locale === 'function'
            ? 'a function'
            : String(locale);
    return [
      `${INVALID_LOCALE_TYPE} locale must be a string such as "de-DE"; received ${received}. Using ${fallback}.`,
    ];
  }
  if (matchLocale(locale)) return [];
  return [
    `${LOCALE_WARNING_PREFIX}${locale}" is not supported; using en-US. Supported: ${SUPPORTED_LOCALES.join(', ')}`,
  ];
}
