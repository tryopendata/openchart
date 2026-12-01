import { matchLocale, SUPPORTED_LOCALES } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';

const LOCALE_WARNING_PREFIX = 'locale "';

/** Identify messages emitted by localeWarnings. */
export function isLocaleWarning(message: string): boolean {
  return message.startsWith(LOCALE_WARNING_PREFIX);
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
  validate(spec.locale, '/locale');
  const theme = spec.theme;
  if (theme && typeof theme === 'object' && 'locale' in theme)
    validate(theme.locale, '/theme/locale');
}

/** Warn about unsupported effective locale tags; formatting falls back to en-US. */
export function localeWarnings(locale: string | undefined): string[] {
  if (typeof locale !== 'string' || matchLocale(locale)) return [];
  return [
    `${LOCALE_WARNING_PREFIX}${locale}" is not supported; using en-US. Supported: ${SUPPORTED_LOCALES.join(', ')}`,
  ];
}
