import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../../theme/resolve';
import type { Chrome } from '../../types/spec';
import { computeChrome } from '../chrome';

const theme = resolveTheme();
const compute = (chrome: Chrome | undefined) =>
  computeChrome(chrome, theme, 600, undefined, 'full', undefined, false);
const none = compute(undefined);

describe('computeChrome treats empty text as absent', () => {
  const cases: [string, Chrome][] = [
    ['empty title', { title: '' }],
    ['whitespace title', { title: '   ' }],
    ['empty title object', { title: { text: '' } }],
    ['whitespace subtitle', { subtitle: ' \n ' }],
    ['empty source', { source: '' }],
    ['empty byline', { byline: { text: '' } }],
    ['empty footer', { footer: '  ' }],
    ['empty eyebrow', { eyebrow: '' }],
    ['all empty', { eyebrow: '', title: '', subtitle: '', source: '', byline: '', footer: '' }],
  ];

  it.each(cases)('%s reserves nothing', (_name, chrome) => {
    const result = compute(chrome);
    expect(result.topHeight).toBe(none.topHeight);
    expect(result.bottomHeight).toBe(none.bottomHeight);
    expect(result.title).toBeUndefined();
    expect(result.subtitle).toBeUndefined();
    expect(result.source).toBeUndefined();
    expect(result.byline).toBeUndefined();
    expect(result.footer).toBeUndefined();
  });

  it('keeps a real subtitle when the title is empty', () => {
    const result = compute({ title: '', subtitle: 'Sub' });
    expect(result.title).toBeUndefined();
    expect(result.subtitle?.text).toBe('Sub');
  });

  it('empty brand falls back to the default watermark', () => {
    const result = computeChrome({ brand: '' } as Chrome, theme, 600, undefined, 'full');
    const withDefault = computeChrome(undefined, theme, 600, undefined, 'full');
    expect(result.bottomHeight).toBe(withDefault.bottomHeight);
  });
});
