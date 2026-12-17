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
      validateSpec({ ...chart, theme: { chrome: { [key]: { align: 'justify' } } } }).errors,
    ).toEqual([
      {
        code: 'INVALID_VALUE',
        path: `/theme/chrome/${key}/align`,
        suggestion: 'Use left, center or right, or omit align.',
        message: `theme.chrome.${key}.align must be left, center or right.`,
      },
    ]);
  });
  it.each(['left', 'center', 'right'])('accepts supported alignment %s and logo', (align) => {
    expect(
      validateSpec({
        ...chart,
        theme: {
          logo: { src, height: 20 },
          chrome: { title: { align, fontFamily: 'Georgia', prefix: 'News: ' } },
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
              chrome: { 'a/b~c': { align: false } },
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
        path: '/layer/0/theme/chrome/a~1b~0c/align',
        suggestion: 'Use left, center or right, or omit align.',
        message: 'theme.chrome.a/b~c.align must be left, center or right.',
      },
      {
        code: 'INVALID_VALUE',
        path: '/layer/0/theme/chrome/a~1b~0c',
        message: 'Unknown field "a/b~c" at /layer/0/theme/chrome',
        suggestion:
          'Remove it. Allowed fields: eyebrow, title, subtitle, source, byline or footer.',
      },
    ]);
  });
  it('accepts an absent or cleared logo', () => {
    expect(validateSpec({ ...chart, theme: { logo: null } }).errors).toEqual([]);
    expect(validateSpec(chart).errors).toEqual([]);
  });
});

describe('malformed theme chrome values', () => {
  it.each(['center', 42])('rejects logo position %j', (position) => {
    expect(
      validateSpec({ ...chart, theme: { logo: { src, height: 20, position } } }).errors,
    ).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/theme/logo/position',
        message: 'theme.logo.position must be top-left, top-right, bottom-left or bottom-right.',
        suggestion: 'Use top-left, top-right, bottom-left or bottom-right, or omit position.',
      },
    ]);
  });
  it.each(['prefix', 'fontFamily'])('rejects non-string %s', (field) => {
    expect(
      validateSpec({ ...chart, theme: { chrome: { source: { [field]: 42 } } } }).errors,
    ).toEqual([
      {
        code: 'INVALID_VALUE',
        path: `/theme/chrome/source/${field}`,
        message: `theme.chrome.source.${field} must be a string.`,
        suggestion: `Use a string for ${field}, or omit it.`,
      },
    ]);
  });
  it.each([
    [
      { theme: { logo: 42 } },
      '/theme/logo',
      'theme.logo must be an object or null.',
      'Use a logo object, null, or omit theme.logo.',
    ],
    [
      { theme: { logo: { src, height: 20, width: -1 } } },
      '/theme/logo/width',
      'theme.logo.width must be a positive number.',
      'Set theme.logo.width to a finite number greater than zero, or omit it.',
    ],
    [
      { theme: { logo: { src, height: 20, alt: 42 } } },
      '/theme/logo/alt',
      'theme.logo.alt must be a string.',
      'Use a string for alt, or omit it.',
    ],
    [
      { chrome: { logo: 'false' } },
      '/chrome/logo',
      'chrome.logo must be a boolean.',
      'Use true or false, or omit chrome.logo.',
    ],
  ])('rejects malformed value at %s', (input, path, message, suggestion) => {
    expect(validateSpec({ ...chart, ...input }).errors).toEqual([
      { code: 'INVALID_VALUE', path, message, suggestion },
    ]);
  });
});
