import { matchLocale, SUPPORTED_LOCALES } from '@opendata-ai/openchart-core';

/** Warn about unsupported effective locale tags; formatting falls back to en-US. */
export function localeWarnings(locale: string | undefined): string[] {
  if (locale === undefined || matchLocale(locale)) return [];
  return [
    `locale "${locale}" is not supported; using en-US. Supported: ${SUPPORTED_LOCALES.join(', ')}`,
  ];
}
