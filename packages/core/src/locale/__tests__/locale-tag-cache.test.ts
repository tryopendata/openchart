import { describe, expect, it } from 'vitest';
import { localeTag } from '../format-locale';

describe('localeTag', () => {
  it('resolves aliases and falls back to en-US for unsupported tags on every call', () => {
    for (let i = 0; i < 200; i++) expect(localeTag(`xx-${i}`)).toBe('en-US');
    expect(localeTag('de')).toBe('de-DE');
    expect(localeTag('de')).toBe('de-DE');
  });
});
