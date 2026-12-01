import { describe, expect, it } from 'vitest';
import { validateSpec } from '../validate';

const chart = {
  mark: 'point',
  data: [{ x: 1, y: 2 }],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
};
const src = 'data:image/svg+xml,<svg viewBox="0 0 3 1"/>';

describe('theme chrome validation', () => {
  it.each([
    'javascript:x',
    'https://example.com/logo.png',
    'data:text/html,x',
    'data:image/png;base64,"><script>',
    42,
  ])('rejects unsafe logo %j', (src) => {
    expect(validateSpec({ ...chart, theme: { logo: { src, height: 20 } } }).errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/theme/logo/src',
        suggestion: 'Use a PNG or SVG data URL, or omit theme.logo.',
        message: 'theme.logo.src must be a data:image/png;base64 or data:image/svg+xml URL.',
      },
    ]);
  });
  it.each([
    0,
    -1,
    '20',
    null,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ])('rejects logo height %j', (height) => {
    expect(validateSpec({ ...chart, theme: { logo: { src, height } } }).errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/theme/logo/height',
        suggestion: 'Set theme.logo.height to a finite number greater than zero.',
        message: 'theme.logo.height must be a positive number.',
      },
    ]);
  });
  it.each([
    'eyebrow',
    'title',
    'subtitle',
    'source',
    'byline',
    'footer',
  ])('validates alignment on %s', (key) => {
    expect(
      validateSpec({ ...chart, theme: { chrome: { [key]: { textAlign: 'justify' } } } }).errors,
    ).toEqual([
      {
        code: 'INVALID_VALUE',
        path: `/theme/chrome/${key}/textAlign`,
        suggestion: 'Use left, center or right, or omit textAlign.',
        message: `theme.chrome.${key}.textAlign must be left, center or right.`,
      },
    ]);
  });
  it.each(['left', 'center', 'right'])('accepts supported alignment %s and logo', (textAlign) => {
    expect(
      validateSpec({
        ...chart,
        theme: {
          logo: { src, height: 20 },
          chrome: { title: { textAlign, fontFamily: 'Georgia', prefix: 'News: ' } },
        },
      }).errors,
    ).toEqual([]);
  });
  it('checks layer themes with escaped JSON pointer keys', () => {
    expect(
      validateSpec({
        layer: [
          {
            ...chart,
            theme: {
              chrome: { 'a/b~c': { textAlign: false } },
              logo: { src: 'https:x', height: -1 },
            },
          },
        ],
      }).errors,
    ).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/layer/0/theme/logo/src',
        suggestion: 'Use a PNG or SVG data URL, or omit theme.logo.',
        message: 'theme.logo.src must be a data:image/png;base64 or data:image/svg+xml URL.',
      },
      {
        code: 'INVALID_VALUE',
        path: '/layer/0/theme/logo/height',
        suggestion: 'Set theme.logo.height to a finite number greater than zero.',
        message: 'theme.logo.height must be a positive number.',
      },
      {
        code: 'INVALID_VALUE',
        path: '/layer/0/theme/chrome/a~1b~0c/textAlign',
        suggestion: 'Use left, center or right, or omit textAlign.',
        message: 'theme.chrome.a/b~c.textAlign must be left, center or right.',
      },
    ]);
  });
  it('accepts an absent or cleared logo', () => {
    expect(validateSpec({ ...chart, theme: { logo: null } }).errors).toEqual([]);
    expect(validateSpec(chart).errors).toEqual([]);
  });
});
