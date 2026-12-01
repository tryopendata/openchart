import { describe, expect, it } from 'vitest';
import { isSupportedLocale, matchLocale, SUPPORTED_LOCALES } from '../supported';

const tags = ['en-US', 'en-GB', 'de-DE', 'fr-FR', 'es-ES', 'pt-BR', 'pt-PT', 'it-IT', 'nl-NL'];

describe('supported locales', () => {
  it.each([42, null])('rejects the non-string tag %j at runtime', (value) => {
    expect(Reflect.apply(matchLocale, undefined, [value])).toBeNull();
  });

  it('lists the supported tags in order', () => {
    expect(SUPPORTED_LOCALES).toEqual(tags);
  });

  it.each(tags)('recognizes and matches %s', (tag) => {
    expect(isSupportedLocale(tag)).toBe(true);
    expect(matchLocale(tag)).toBe(tag);
  });

  it('matches canonical tags case-insensitively', () => {
    expect(matchLocale('DE-de')).toBe('de-DE');
    expect(isSupportedLocale('DE-de')).toBe(false);
  });

  it.each([
    ['de', 'de-DE'],
    ['en', 'en-US'],
    ['fr', 'fr-FR'],
    ['es', 'es-ES'],
    ['it', 'it-IT'],
    ['nl', 'nl-NL'],
    ['pt', 'pt-BR'],
  ])('matches the bare language %s to %s', (language, tag) => {
    expect(matchLocale(language)).toBe(tag);
    expect(matchLocale(language.toUpperCase())).toBe(tag);
    expect(isSupportedLocale(language)).toBe(false);
  });

  it.each(['de-CH', 'xx-YY', 'en-AU', '', ' de-DE '])('rejects unsupported tag %j', (tag) => {
    expect(matchLocale(tag)).toBeNull();
    expect(isSupportedLocale(tag)).toBe(false);
  });
});
