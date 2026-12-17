/**
 * An authored theme source is checked on its own before merging: invalid
 * leaves are left out with an issue at their pointer, valid siblings stay,
 * arrays and light/dark pairs go whole, and nothing in the input changes.
 */

import { describe, expect, it } from 'vitest';
import type { ThemeConfig } from '../../../types/spec';
import { checkThemeOverrides } from '../index';

const PREFIX = '/options/theme';
const LOGO = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E';

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function check(theme: unknown) {
  const before = structuredClone(theme);
  const result = checkThemeOverrides(deepFreeze(theme), PREFIX);
  expect(theme).toEqual(before);
  return { ...result, paths: result.issues.map((issue) => issue.path).sort() };
}

describe('valid portable themes', () => {
  const portable: ThemeConfig = {
    locale: 'de-DE',
    logo: { src: LOGO, height: 24, width: 60, position: 'top-right', alt: 'Desk' },
    colors: {
      categorical: ['#0a879e', { light: '#bf7e1f', dark: '#f9be78' }, 'oklch(62% 0.1 250)'],
      categoricalFill: ['var(--brand, #1390a0)'],
      sequential: { brand: ['#eef', { light: '#88a', dark: '#335' }] },
      diverging: { split: ['#a00', '#fff', '#00a'] },
      defaultSequential: 'brand',
      text: 'color-mix(in srgb, var(--ink) 80%, white)',
      background: 'transparent',
      gridline: { light: 'rgba(0,0,0,0.05)', dark: 'rgba(255,255,255,0.06)' },
      mapNoDataFill: 'url(#hatch)',
    },
    fonts: {
      family: 'var(--font-sans, "Inter Variable", system-ui)',
      mono: '"JetBrains Mono", monospace',
      sizes: { title: 30, axisTick: 11, endpointLabel: 13 },
      weights: { normal: 400, bold: 700 },
    },
    spacing: { padding: 0, chromeGap: 0, endpointColumnGap: 18 },
    borderRadius: 0,
    chrome: {
      title: { fontSize: 28, fontWeight: 650, lineHeight: 1.2, align: 'center', prefix: '§ ' },
    },
    rule: { color: '#c00', width: 0, thickness: 3 },
    seriesStrategy: 'accent-neutral',
  };

  it('returns the input itself with no issues, explicit zeros included', () => {
    const result = checkThemeOverrides(portable, PREFIX);
    expect(result).toEqual({ value: portable, issues: [] });
    expect(result.value).toBe(portable);
  });

  it('accepts the categorical shorthand and explicit null clears', () => {
    const theme = { colors: ['#123456', '#654321'], logo: null, rule: null };
    expect(checkThemeOverrides(theme, PREFIX)).toEqual({ value: theme, issues: [] });
  });

  it('reports nothing for an absent source', () => {
    expect(checkThemeOverrides(undefined, PREFIX)).toEqual({ value: undefined, issues: [] });
  });
});

describe('invalid leaves fall back alone', () => {
  it('drops a non-numeric title size and keeps every sibling', () => {
    const { value, issues } = check({
      fonts: { family: 'Inter', sizes: { title: 'big', body: 14 } },
      colors: { text: '#204060' },
    });
    expect(value).toEqual({
      fonts: { family: 'Inter', sizes: { body: 14 } },
      colors: { text: '#204060' },
    });
    expect(issues).toEqual([
      {
        code: 'INVALID_TYPE',
        path: '/options/theme/fonts/sizes/title',
        message: 'fonts.sizes.title must be a finite number from 1 to 512.',
        suggestion: 'Use a font size in pixels from 1 to 512.',
      },
    ]);
  });

  it.each([
    ['fonts', 'sizes', 'title', Number.NaN],
    ['fonts', 'sizes', 'axisTick', 0],
    ['fonts', 'sizes', 'body', 513],
    ['fonts', 'weights', 'bold', 0],
    ['fonts', 'weights', 'bold', 1001],
    ['spacing', 'padding', undefined, -1],
    ['spacing', 'chromeGap', undefined, Number.POSITIVE_INFINITY],
    ['chrome', 'title', 'lineHeight', 0],
    ['chrome', 'title', 'fontWeight', '600'],
  ] as const)('rejects %s.%s.%s = %s at its own pointer', (group, key, leaf, bad) => {
    const theme =
      leaf === undefined ? { [group]: { [key]: bad } } : { [group]: { [key]: { [leaf]: bad } } };
    const { value, paths } = check({ ...theme, borderRadius: 4 });
    expect(value).toEqual({ borderRadius: 4 });
    expect(paths).toEqual([
      [PREFIX, group, key, leaf].filter((part) => part !== undefined).join('/'),
    ]);
  });

  it('rejects unsafe declarations in colors, chrome colors and font lists', () => {
    const { value, paths } = check({
      fonts: { family: 'Inter;}</style><script>alert(1)</script>', mono: '"Fira Code' },
      colors: {
        gridline: 'red; background:url(https://unsafe.invalid)',
        axis: 'image-set("x.png" 1x)',
        text: '',
        annotationRule: 'red;opacity:0',
        positive: '#15803d',
      },
      chrome: { title: { color: '#fff}body{color:red', fontFamily: 'a\u0000b' } },
    });
    expect(value).toEqual({ colors: { positive: '#15803d' } });
    expect(paths).toEqual([
      `${PREFIX}/chrome/title/color`,
      `${PREFIX}/chrome/title/fontFamily`,
      `${PREFIX}/colors/annotationRule`,
      `${PREFIX}/colors/axis`,
      `${PREFIX}/colors/gridline`,
      `${PREFIX}/colors/text`,
      `${PREFIX}/fonts/family`,
      `${PREFIX}/fonts/mono`,
    ]);
  });

  it('rejects unknown and misspelled keys without touching the known ones', () => {
    const { value, paths } = check({
      colours: { text: '#000' },
      fonts: { size: { title: 30 }, mono: 'monospace' },
    });
    expect(value).toEqual({ fonts: { mono: 'monospace' } });
    expect(paths).toEqual([`${PREFIX}/colours`, `${PREFIX}/fonts/size`]);
  });

  it('rejects wrong enums, a non-string locale and nested non-objects', () => {
    const { value, paths } = check({
      seriesStrategy: 'rainbow',
      locale: 7,
      spacing: [12],
      chrome: { title: { align: 'justify' }, subtitle: 'bold' },
      borderRadius: 2,
    });
    expect(value).toEqual({ borderRadius: 2 });
    expect(paths).toEqual([
      `${PREFIX}/chrome/subtitle`,
      `${PREFIX}/chrome/title/align`,
      `${PREFIX}/locale`,
      `${PREFIX}/seriesStrategy`,
      `${PREFIX}/spacing`,
    ]);
  });
});

describe('pairs and arrays are atomic', () => {
  it('drops a half pair or a pair with extra keys whole', () => {
    const { value, paths } = check({
      colors: {
        text: { light: '#111' },
        gridline: { light: '#eee', dark: '#222', auto: '#888' },
        axis: { light: '#71717a', dark: 'url(https://unsafe.invalid)' },
        hairline: { light: '#ddd', dark: '#333' },
      },
    });
    expect(value).toEqual({ colors: { hairline: { light: '#ddd', dark: '#333' } } });
    expect(paths).toEqual([
      `${PREFIX}/colors/axis/dark`,
      `${PREFIX}/colors/gridline/auto`,
      `${PREFIX}/colors/text`,
    ]);
  });

  it('drops a palette with one bad, missing or paired-wrong slot and keeps the other palette', () => {
    const sparse = new Array<string>(3);
    sparse[0] = '#111';
    sparse[2] = '#333';
    for (const categorical of [['#111', 'x;y', '#333'], sparse, ['#111', { light: '#222' }], []]) {
      const { value, issues } = check({
        colors: { categorical, categoricalFill: ['#aaa', '#bbb'] },
      });
      expect(value).toEqual({ colors: { categoricalFill: ['#aaa', '#bbb'] } });
      expect(issues).toHaveLength(1);
      expect(issues[0].path.startsWith(`${PREFIX}/colors/categorical`)).toBe(true);
    }
  });

  it('drops a bad shorthand palette and a bad ramp, keeping the good ramp', () => {
    expect(check({ colors: ['#111', 42] }).paths).toEqual([`${PREFIX}/colors/1`]);
    const { value, paths } = check({
      colors: { sequential: { good: ['#eef', '#113'], bad: ['#eef', null], flat: '#fff' } },
    });
    expect(value).toEqual({ colors: { sequential: { good: ['#eef', '#113'] } } });
    expect(paths).toEqual([
      `${PREFIX}/colors/sequential/bad/1`,
      `${PREFIX}/colors/sequential/flat`,
    ]);
  });
});

describe('logo', () => {
  it('keeps a logo with a bad optional field and drops one without a usable source', () => {
    expect(check({ logo: { src: LOGO, height: 20, width: -5 } })).toMatchObject({
      value: { logo: { src: LOGO, height: 20 } },
      paths: [`${PREFIX}/logo/width`],
    });
    expect(check({ logo: { src: 'https://unsafe.invalid/logo.png', height: 20 } })).toMatchObject({
      value: undefined,
      paths: [`${PREFIX}/logo/src`],
    });
    expect(check({ logo: { src: LOGO } }).paths).toEqual([`${PREFIX}/logo`]);
    expect(check({ logo: { src: LOGO, height: 0 } }).paths).toEqual([`${PREFIX}/logo/height`]);
  });
});

describe('hostile input never throws', () => {
  it('drops prototype keys without polluting any prototype', () => {
    const theme = JSON.parse(
      '{"__proto__": {"polluted": true}, "colors": {"constructor": "#000", "text": "#111"}, "spacing": {"prototype": 1}}',
    );
    const { value, paths } = check(theme);
    expect(value).toEqual({ colors: { text: '#111' } });
    expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(paths).toEqual([
      `${PREFIX}/__proto__`,
      `${PREFIX}/colors/constructor`,
      `${PREFIX}/spacing/prototype`,
    ]);
  });

  it('drops a palette named after a prototype key instead of copying it onto the result', () => {
    const theme = JSON.parse(
      '{"colors": {"sequential": {"__proto__": ["#fff", "#000"], "constructor": ["#eee"], "blue": ["#eef", "#113"]}}}',
    );
    const { value, paths } = check(theme);
    const ramps = (value as { colors: { sequential: Record<string, unknown> } }).colors.sequential;
    expect(Object.getPrototypeOf(ramps)).toBe(Object.prototype);
    expect(Object.keys(ramps)).toEqual(['blue']);
    expect(paths).toEqual([
      `${PREFIX}/colors/sequential/__proto__`,
      `${PREFIX}/colors/sequential/constructor`,
    ]);
  });

  it('refuses circular objects and arrays', () => {
    const fonts: Record<string, unknown> = { family: 'Inter' };
    fonts.sizes = fonts;
    const palette: unknown[] = ['#111'];
    palette.push(palette);
    const result = checkThemeOverrides(
      { fonts, colors: { categorical: palette, text: '#222' } },
      PREFIX,
    );
    expect(result.value).toEqual({ fonts: { family: 'Inter' }, colors: { text: '#222' } });
    expect(result.issues.map((issue) => [issue.path, issue.message])).toEqual([
      [`${PREFIX}/fonts/sizes`, 'fonts.sizes refers to itself.'],
      [
        `${PREFIX}/colors/categorical/1`,
        'colors.categorical[1] must be a color string or a { light, dark } pair.',
      ],
    ]);
  });

  it('drops an object whose getter throws and keeps its siblings', () => {
    const theme = { borderRadius: 6 };
    Object.defineProperty(theme, 'colors', {
      enumerable: true,
      get() {
        throw new Error('denied');
      },
    });
    const { value, issues } = checkThemeOverrides(theme, PREFIX);
    expect(value).toEqual({ borderRadius: 6 });
    expect(issues.map((issue) => issue.path)).toEqual([`${PREFIX}/colors`]);
  });

  it('reports a whole source that is not an object', () => {
    for (const input of [null, 'dark', 42, ['#111'], () => 0]) {
      const result = checkThemeOverrides(input, '/theme');
      expect(result.value).toBeUndefined();
      expect(result.issues.map((issue) => issue.path)).toEqual(['/theme']);
    }
  });

  it('reports a proxy that cannot be enumerated at the source root', () => {
    const hostile = new Proxy(
      {},
      {
        ownKeys: () => {
          throw new Error('nope');
        },
      },
    );
    expect(checkThemeOverrides(hostile, '/theme').issues).toEqual([
      {
        path: '/theme',
        message: 'The theme could not be read.',
        suggestion: 'Pass plain JSON data.',
      },
    ]);
  });
});
