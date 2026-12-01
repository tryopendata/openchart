/** Locale tags supported by the built-in formatters. */
export const SUPPORTED_LOCALES = [
  'en-US',
  'en-GB',
  'de-DE',
  'fr-FR',
  'es-ES',
  'pt-BR',
  'pt-PT',
  'it-IT',
  'nl-NL',
] as const;

/** A canonical locale tag supported by the built-in formatters. */
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/** Whether a tag is a canonical supported locale (case-sensitive). */
export function isSupportedLocale(tag: string): tag is SupportedLocale {
  return SUPPORTED_LOCALES.some((locale) => locale === tag);
}

/** Match a supported tag or bare-language alias, ignoring case; no region fallback. */
export function matchLocale(tag: string): SupportedLocale | null {
  if (typeof tag !== 'string') return null;
  const lower = tag.toLowerCase();
  const exact = SUPPORTED_LOCALES.find((locale) => locale.toLowerCase() === lower);
  if (exact) return exact;
  const aliases: Record<string, SupportedLocale> = {
    de: 'de-DE',
    en: 'en-US',
    fr: 'fr-FR',
    es: 'es-ES',
    it: 'it-IT',
    nl: 'nl-NL',
    pt: 'pt-BR',
  };
  return Object.hasOwn(aliases, lower) ? aliases[lower] : null;
}
