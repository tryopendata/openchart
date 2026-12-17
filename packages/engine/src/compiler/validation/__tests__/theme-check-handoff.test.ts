/**
 * A spec theme passes two checks: the specialized validators (logo, chrome
 * styles, ramps, paint and font injection), whose wording and codes callers
 * rely on, and then the shared core check for every leaf they don't cover.
 * Each rejected leaf is reported once, with the specialized wording when one
 * applies, at its own authored path.
 */
import { describe, expect, it } from 'vitest';
import { validateSpec } from '../../validate';

const leaf = {
  mark: 'bar',
  data: [{ a: 'x', b: 1 }],
  encoding: { x: { field: 'a', type: 'nominal' }, y: { field: 'b', type: 'quantitative' } },
};

const LOGO_SRC = {
  code: 'INVALID_VALUE',
  message: 'theme.logo.src must be a data:image/png;base64 or data:image/svg+xml URL.',
  suggestion: 'Use a PNG or SVG data URL, or omit theme.logo.',
};

describe('theme leaves the specialized checks accept but core rejects', () => {
  it('reports an oversized logo with the core bound after a specialized logo error', () => {
    expect(
      validateSpec({ ...leaf, theme: { logo: { src: 'https://x.test/a.png', height: 5000 } } })
        .errors,
    ).toEqual([
      { ...LOGO_SRC, path: '/theme/logo/src' },
      {
        code: 'INVALID_VALUE',
        path: '/theme/logo/height',
        message: 'logo.height must be greater than 0 and at most 4096.',
        suggestion: 'Use a number of pixels greater than zero.',
      },
    ]);
  });

  it('reports an empty ramp from core next to a specialized ramp type error', () => {
    expect(
      validateSpec({ ...leaf, theme: { colors: { sequential: { a: 'x', b: [] } } } }).errors,
    ).toEqual([
      {
        code: 'INVALID_TYPE',
        path: '/theme/colors/sequential/a',
        message: 'theme.colors.sequential.a must be an array of stops.',
        suggestion: 'Use an array of color strings or { light, dark } pairs.',
      },
      {
        code: 'INVALID_VALUE',
        path: '/theme/colors/sequential/b',
        message: 'colors.sequential.b needs at least 1 item.',
        suggestion: 'Add a color, or omit the array.',
      },
    ]);
  });

  it('reports an unsafe chrome font from core next to a specialized alignment error', () => {
    expect(
      validateSpec({
        ...leaf,
        theme: { chrome: { title: { align: 'justify', fontFamily: 'a;b' } } },
      }).errors,
    ).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/theme/chrome/title/align',
        message: 'theme.chrome.title.align must be left, center or right.',
        suggestion: 'Use left, center or right, or omit align.',
      },
      {
        code: 'INVALID_VALUE',
        path: '/theme/chrome/title/fontFamily',
        message: 'chrome.title.fontFamily contains a CSS delimiter such as ; { } < > @ or \\.',
        suggestion: 'Use a font stack such as "Inter, system-ui, sans-serif".',
      },
    ]);
  });
});

describe('themes on a layered spec', () => {
  it('reports the root theme and a leaf theme each at its own path, once per leaf', () => {
    const spec = {
      theme: { colors: { categorical: ['url(x)'] } },
      layer: [
        leaf,
        { ...leaf, theme: { logo: { height: 0 }, fonts: { sizes: { title: 'big' } } } },
      ],
    };
    expect(validateSpec(spec).errors).toEqual([
      {
        code: 'INVALID_VALUE',
        path: '/theme/colors/categorical/0',
        message:
          'theme.colors.categorical[0] "url(x)" is not allowed: colors may not contain CSS declarations or resource references.',
        suggestion: 'Use a color such as "#1b7fa3", "rgb(27 127 163)" or a named color.',
      },
      { ...LOGO_SRC, path: '/layer/1/theme/logo/src' },
      {
        code: 'INVALID_VALUE',
        path: '/layer/1/theme/logo/height',
        message: 'theme.logo.height must be a positive number.',
        suggestion: 'Set theme.logo.height to a finite number greater than zero.',
      },
      {
        code: 'INVALID_TYPE',
        path: '/layer/1/theme/fonts/sizes/title',
        message: 'fonts.sizes.title must be a finite number from 1 to 512.',
        suggestion: 'Use a font size in pixels from 1 to 512.',
      },
    ]);
  });
});

it('distinguishes wrong theme types from out-of-range values at their authored paths', () => {
  const theme = {
    fonts: { family: 7, sizes: { title: 'large', subtitle: -1 } },
    spacing: { padding: '4' },
    rule: { width: 'x' },
    chrome: { title: { prefix: false } },
  };
  const result = validateSpec({ ...leaf, theme });
  expect(result.errors.map(({ path, code }) => [path, code]).sort()).toEqual([
    ['/theme/chrome/title/prefix', 'INVALID_TYPE'],
    ['/theme/fonts/family', 'INVALID_TYPE'],
    ['/theme/fonts/sizes/subtitle', 'INVALID_VALUE'],
    ['/theme/fonts/sizes/title', 'INVALID_TYPE'],
    ['/theme/rule/width', 'INVALID_TYPE'],
    ['/theme/spacing/padding', 'INVALID_TYPE'],
  ]);
});
