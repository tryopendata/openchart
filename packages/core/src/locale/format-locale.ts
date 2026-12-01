import { format, formatLocale, formatPrefix } from 'd3-format';
import { timeFormat, timeFormatLocale, timeParse, utcFormat, utcParse } from 'd3-time-format';
import { LOCALE_DEFINITIONS } from './definitions';
import { matchLocale, type SupportedLocale } from './supported';

const DEFAULT_NUMBER_LOCALE = { format, formatPrefix };
const DEFAULT_TIME_LOCALE = { format: timeFormat, parse: timeParse, utcFormat, utcParse };
const LOCALE_TAGS = new Map<string, SupportedLocale>();
const NUMBER_LOCALES = new Map<SupportedLocale, ReturnType<typeof formatLocale>>();
const TIME_LOCALES = new Map<SupportedLocale, ReturnType<typeof timeFormatLocale>>();
const NUMBER_FORMATTERS = new Map<SupportedLocale, Map<string, (value: number) => string>>();

/** Resolve tags and aliases, falling back silently; compilation owns warnings. */
export function localeTag(locale?: string): SupportedLocale {
  if (locale === undefined || locale === 'en-US' || typeof locale !== 'string') return 'en-US';
  const cached = LOCALE_TAGS.get(locale);
  if (cached) return cached;
  const matched = matchLocale(locale);
  if (!matched) return 'en-US';
  LOCALE_TAGS.set(locale, matched);
  return matched;
}

/** Reuse one d3 number locale per tag, preserving the existing US module defaults. */
export function getNumberLocale(locale?: string): ReturnType<typeof formatLocale> {
  if (locale === undefined || locale === 'en-US') return DEFAULT_NUMBER_LOCALE;
  const tag = localeTag(locale);
  if (tag === 'en-US') return DEFAULT_NUMBER_LOCALE;
  let result = NUMBER_LOCALES.get(tag);
  if (!result) {
    result = formatLocale(LOCALE_DEFINITIONS[tag].number);
    NUMBER_LOCALES.set(tag, result);
  }
  return result;
}

/** Reuse one d3 time locale per tag, preserving the existing US module defaults. */
export function getTimeLocale(locale?: string): ReturnType<typeof timeFormatLocale> {
  if (locale === undefined || locale === 'en-US') return DEFAULT_TIME_LOCALE;
  return getTimeLocaleForTag(localeTag(locale));
}

/** Read a time locale for an already resolved tag without matching it again. */
export function getTimeLocaleForTag(tag: SupportedLocale): ReturnType<typeof timeFormatLocale> {
  if (tag === 'en-US') return DEFAULT_TIME_LOCALE;
  let result = TIME_LOCALES.get(tag);
  if (!result) {
    result = timeFormatLocale(LOCALE_DEFINITIONS[tag].time);
    TIME_LOCALES.set(tag, result);
  }
  return result;
}

/** Localize a built-in number pattern; US calls keep their module-level formatter. */
export function numberFormatter(
  fallback: (value: number) => string,
  pattern: string,
  locale?: string,
): (value: number) => string {
  if (locale === undefined || locale === 'en-US') return fallback;
  const tag = localeTag(locale);
  if (tag === 'en-US') return fallback;
  let cache = NUMBER_FORMATTERS.get(tag);
  if (!cache) {
    cache = new Map();
    NUMBER_FORMATTERS.set(tag, cache);
  }
  let formatter = cache.get(pattern);
  if (!formatter) {
    formatter = getNumberLocale(tag).format(pattern);
    cache.set(pattern, formatter);
  }
  return formatter;
}
