/**
 * The promoted headline family and eyebrow ink across sources, modes and
 * presets: the built-in display face applies only while nobody chose a
 * family, and the eyebrow takes its dark ink wherever the surface is dark.
 */

import { describe, expect, it } from 'vitest';
import type { ThemeConfig } from '../../types/spec';
import { adaptTheme } from '../dark-mode';
import { DEFAULT_THEME } from '../defaults';
import { broadsheet, clarity, essay, legacyEditorial, terminal, wire } from '../presets';
import { resolveTheme } from '../resolve';
import { resolveThemeScope } from '../scope';

const INTER = DEFAULT_THEME.fonts.family;
const DISPLAY = `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${INTER}`;
const GEORGIA = 'Georgia, serif';

describe('headline family', () => {
  it.each([
    ['no theme', undefined, DISPLAY],
    ['a title weight only', { chrome: { title: { fontWeight: 600 } } }, DISPLAY],
    ['an authored general family', { fonts: { family: GEORGIA } }, undefined],
    ['the default family set explicitly', { fonts: { family: INTER } }, undefined],
    ['an authored title family', { chrome: { title: { fontFamily: 'Playfair' } } }, 'Playfair'],
    [
      'a title family beside a general family',
      { fonts: { family: GEORGIA }, chrome: { title: { fontFamily: 'Playfair' } } },
      'Playfair',
    ],
    ['a blank title family', { chrome: { title: { fontFamily: '  ' } } }, DISPLAY],
    ['a null title family', { chrome: { title: { fontFamily: null } } }, DISPLAY],
    ['a zero title family', { chrome: { title: { fontFamily: 0 } } }, DISPLAY],
    ['a null general family', { fonts: { family: null } }, DISPLAY],
    ['an empty general family', { fonts: { family: '' } }, DISPLAY],
  ] as Array<
    [string, ThemeConfig | undefined, string | undefined]
  >)('%s resolves the expected headline family', (_label, config, expected) => {
    for (const theme of [resolveTheme(config), adaptTheme(resolveTheme(config))]) {
      expect(theme.chrome.title.fontFamily).toBe(expected);
    }
  });

  it('lets a host general family replace the headline face, below an authored title face', () => {
    const hostTheme = { '--oc-font-family': GEORGIA };
    expect(resolveThemeScope({ hostTheme }).chrome.title.fontFamily).toBeUndefined();
    expect(resolveThemeScope({ hostTheme }).fonts.family).toBe(GEORGIA);
    expect(
      resolveThemeScope({ hostTheme, theme: { chrome: { title: { fontFamily: 'Playfair' } } } })
        .chrome.title.fontFamily,
    ).toBe('Playfair');
    expect(resolveThemeScope({}).chrome.title.fontFamily).toBe(DISPLAY);
  });

  it('treats the display face on a resolved base as a default an authored family replaces', () => {
    const base = resolveTheme();
    expect(resolveTheme({ fonts: { family: GEORGIA } }, base).chrome.title.fontFamily).toBe(
      undefined,
    );
    expect(resolveTheme(undefined, base).chrome.title.fontFamily).toBe(DISPLAY);
  });

  it('keeps a custom base title face and drops the display face for a custom base family', () => {
    const faced = {
      ...DEFAULT_THEME,
      chrome: {
        ...DEFAULT_THEME.chrome,
        title: { ...DEFAULT_THEME.chrome.title, fontFamily: 'X' },
      },
    };
    expect(resolveTheme({ fonts: { family: GEORGIA } }, faced).chrome.title.fontFamily).toBe('X');
    const serif = { ...DEFAULT_THEME, fonts: { ...DEFAULT_THEME.fonts, family: GEORGIA } };
    expect(resolveTheme(undefined, serif).chrome.title.fontFamily).toBeUndefined();
  });

  it('keeps each preset headline on its own family and weight', () => {
    expect(resolveTheme(essay).chrome.title).toMatchObject({ fontWeight: 600 });
    expect(resolveTheme(essay).chrome.title.fontFamily).toBeUndefined();
    expect(resolveTheme(essay).fonts.family).toContain('Source Serif 4');
    expect(resolveTheme(wire).chrome.title.fontFamily).toBeUndefined();
    expect(resolveTheme(wire).fonts.family).toContain('JetBrains Mono');
    for (const preset of [broadsheet, terminal, legacyEditorial]) {
      const theme = resolveTheme(preset);
      expect(theme.chrome.title.fontFamily).toBeUndefined();
      expect(theme.fonts.family).toBe(INTER);
    }
    expect(resolveTheme(legacyEditorial).chrome.title.fontWeight).toBe(600);
    expect(resolveTheme(broadsheet).chrome.title.fontWeight).toBe(700);
    expect(resolveTheme(clarity).chrome.title).toMatchObject({
      fontFamily: DISPLAY,
      fontWeight: 700,
    });
  });

  it('never writes the headline family into the authored input', () => {
    const config: ThemeConfig = { chrome: { title: { fontWeight: 600 } } };
    const snapshot = structuredClone(config);
    resolveTheme(config);
    adaptTheme(resolveTheme(config));
    expect(config).toEqual(snapshot);
    expect(DEFAULT_THEME.chrome.title.fontFamily).toBeUndefined();
  });
});

describe('eyebrow ink', () => {
  it('takes the dark ink in dark mode and on a dark authored canvas', () => {
    expect(resolveTheme().chrome.eyebrow.color).toBe('#0e7490');
    expect(adaptTheme(resolveTheme()).chrome.eyebrow.color).toBe('#06b6d4');
    expect(resolveThemeScope({ darkMode: true }).chrome.eyebrow.color).toBe('#06b6d4');
    expect(resolveTheme({ colors: { background: '#111111' } }).chrome.eyebrow.color).toBe(
      '#06b6d4',
    );
    expect(resolveTheme({ colors: { background: '#faf8f5' } }).chrome.eyebrow.color).toBe(
      '#0e7490',
    );
  });

  it('keeps an authored eyebrow, including one equal to the light default', () => {
    for (const color of ['#0e7490', '#123456', { light: '#0e7490', dark: '#0e7490' }]) {
      const config: ThemeConfig = { chrome: { eyebrow: { color } } };
      const expected = typeof color === 'string' ? color : color.dark;
      expect(adaptTheme(resolveTheme(config)).chrome.eyebrow.color).toBe(expected);
      expect(
        resolveTheme({ ...config, colors: { background: '#111111' } }).chrome.eyebrow.color,
      ).toBe(expected);
    }
    expect(adaptTheme(resolveTheme(legacyEditorial)).chrome.eyebrow.color).toBe('#06b6d4');
    expect(resolveTheme(clarity).chrome.eyebrow.color).toBe('#0f766e');
    expect(adaptTheme(resolveTheme(clarity)).chrome.eyebrow.color).toBe('#5eead4');
    expect(resolveTheme(terminal).chrome.eyebrow.color).toBe('#22d3ee');
  });

  it('round-trips through repeated mode changes without drifting', () => {
    const light = resolveTheme();
    const dark = adaptTheme(light);
    expect(adaptTheme(dark)).toBe(dark);
    expect(resolveThemeScope({ darkMode: false }).chrome.eyebrow.color).toBe('#0e7490');
    expect(light.chrome.eyebrow.color).toBe('#0e7490');
  });
});
