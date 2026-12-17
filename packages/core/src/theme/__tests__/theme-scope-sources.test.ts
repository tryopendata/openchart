import { describe, expect, it } from 'vitest';
import {
  ACHROMATIC_RAMP,
  CATEGORICAL_FILL_PALETTE,
  CATEGORICAL_FILL_PALETTE_DARK,
  CATEGORICAL_PALETTE,
  CATEGORICAL_PALETTE_DARK,
} from '../../colors/palettes';
import type { HostThemeDefaults } from '../../styles/host-roles';
import type { ThemeConfig } from '../../types/spec';
import { resolveThemeScope } from '../scope';

const DARK_TEXT = ACHROMATIC_RAMP.fg;
const host: HostThemeDefaults = { '--oc-text': '#314159' };
const spec: ThemeConfig = { colors: { text: '#204060' } };
const option: ThemeConfig = { colors: { text: { light: '#602040', dark: '#f0c0d0' } } };

describe('theme scope source priority', () => {
  // Every combination of the three sources over the defaults, in both modes.
  const cases: [string, Parameters<typeof resolveThemeScope>[0], string, string][] = [
    ['defaults', {}, '#09090b', DARK_TEXT],
    ['host', { hostTheme: host }, '#314159', '#314159'],
    ['spec', { specTheme: spec }, '#204060', '#204060'],
    ['option', { theme: option }, '#602040', '#f0c0d0'],
    ['spec over host', { hostTheme: host, specTheme: spec }, '#204060', '#204060'],
    ['option over host', { hostTheme: host, theme: option }, '#602040', '#f0c0d0'],
    ['option over spec', { specTheme: spec, theme: option }, '#602040', '#f0c0d0'],
    ['all three', { hostTheme: host, specTheme: spec, theme: option }, '#602040', '#f0c0d0'],
  ];
  it.each(cases)('%s resolves text in light and dark mode', (_, scope, light, dark) => {
    expect(resolveThemeScope({ ...scope, darkMode: false }).colors.text).toBe(light);
    expect(resolveThemeScope({ ...scope, darkMode: true }).colors.text).toBe(dark);
  });

  it('lets the spec locale win over every theme locale', () => {
    const scope = { specTheme: { locale: 'fr-FR' }, theme: { locale: 'de-DE' } };
    expect(resolveThemeScope(scope).locale).toBe('de-DE');
    expect(resolveThemeScope({ ...scope, locale: 'es-ES' }).locale).toBe('es-ES');
  });

  it('keeps an authored value equal to the default above a host value', () => {
    const scope = { hostTheme: { '--oc-text': '#314159', '--oc-border-radius': 2 } };
    const authored = { colors: { text: '#09090b' }, borderRadius: 8 };
    for (const darkMode of [false, true]) {
      const theme = resolveThemeScope({ ...scope, specTheme: authored, darkMode });
      expect(theme.colors.text).toBe('#09090b');
      expect(theme.borderRadius).toBe(8);
    }
  });
});

describe('theme scope size specificity', () => {
  const titleSize = (scope: Parameters<typeof resolveThemeScope>[0]) =>
    resolveThemeScope(scope).chrome.title.fontSize;
  const host: HostThemeDefaults = { '--oc-title-size': 32, '--oc-subtitle-size': 17 };

  it('uses the host size over the built-in default for that role', () => {
    const theme = resolveThemeScope({ hostTheme: host });
    expect([theme.chrome.title.fontSize, theme.chrome.subtitle.fontSize]).toEqual([32, 17]);
    expect(titleSize({})).toBe(26);
  });

  it('lets an authored general size beat a specific host size, even at the default value', () => {
    expect(titleSize({ hostTheme: host, specTheme: { fonts: { sizes: { title: 28 } } } })).toBe(28);
    expect(titleSize({ hostTheme: host, theme: { fonts: { sizes: { title: 26 } } } })).toBe(26);
    const subtitle = resolveThemeScope({
      hostTheme: host,
      specTheme: { fonts: { sizes: { subtitle: 15 } } },
    });
    expect(subtitle.chrome.subtitle.fontSize).toBe(15);
  });

  it('lets an authored chrome size beat an authored general size in any layer', () => {
    const general = { fonts: { sizes: { title: 20, small: 10 } } };
    const specific = { chrome: { title: { fontSize: 33 }, source: { fontSize: 16 } } };
    for (const [specTheme, theme] of [
      [general, specific],
      [specific, general],
    ]) {
      const resolved = resolveThemeScope({ hostTheme: host, specTheme, theme });
      expect(resolved.chrome.title.fontSize).toBe(33);
      expect(resolved.chrome.source.fontSize).toBe(16);
      expect(resolved.chrome.footer.fontSize).toBe(10);
    }
  });

  it('keeps host weights and other host leaves below authored ones', () => {
    const theme = resolveThemeScope({
      hostTheme: {
        '--oc-title-weight': 800,
        '--oc-font-family': 'Publisher Sans',
        '--oc-body-size': 15,
      },
      specTheme: { chrome: { title: { fontWeight: 600 } } },
    });
    expect(theme.chrome.title.fontWeight).toBe(600);
    expect(theme.fonts.family).toBe('Publisher Sans');
    expect(theme.fonts.sizes.body).toBe(15);
  });
});

describe('theme scope palette slots', () => {
  const stroke = '#124578';
  const fill = '#2278ae';
  const replace = (palette: readonly string[], slot: number, color: string) =>
    palette.map((value, index) => (index === slot ? color : value));

  it('lets an isolated host stroke supply its own fill in each mode', () => {
    const light = resolveThemeScope({ hostTheme: { '--oc-series-2': stroke } });
    expect(light.colors.categorical).toEqual(replace(CATEGORICAL_PALETTE, 1, stroke));
    expect(light.colors.categoricalFill).toEqual(replace(CATEGORICAL_FILL_PALETTE, 1, stroke));
    const dark = resolveThemeScope({ hostTheme: { '--oc-series-2': stroke }, darkMode: true });
    expect(dark.colors.categorical).toEqual(replace(CATEGORICAL_PALETTE_DARK, 1, stroke));
    expect(dark.colors.categoricalFill).toEqual(replace(CATEGORICAL_FILL_PALETTE_DARK, 1, stroke));
  });

  it('keeps a host fill distinct from its stroke and a lone fill off the stroke', () => {
    const paired = resolveThemeScope({
      hostTheme: { '--oc-series-1': stroke, '--oc-series-1-fill': fill },
    });
    expect(paired.colors.categorical).toEqual(replace(CATEGORICAL_PALETTE, 0, stroke));
    expect(paired.colors.categoricalFill).toEqual(replace(CATEGORICAL_FILL_PALETTE, 0, fill));
    const lone = resolveThemeScope({ hostTheme: { '--oc-series-6-fill': fill } });
    expect(lone.colors.categorical).toEqual([...CATEGORICAL_PALETTE]);
    expect(lone.colors.categoricalFill).toEqual(replace(CATEGORICAL_FILL_PALETTE, 5, fill));
  });

  it('replaces host strokes and fills with an authored stroke palette alone', () => {
    const hostTheme = { '--oc-series-1': stroke, '--oc-series-1-fill': fill };
    for (const darkMode of [false, true]) {
      const theme = resolveThemeScope({
        hostTheme,
        specTheme: { colors: ['#aa0000', { light: '#00aa00', dark: '#55ff55' }] },
        darkMode,
      });
      const expected = ['#aa0000', darkMode ? '#55ff55' : '#00aa00'];
      expect(theme.colors.categorical).toEqual(expected);
      expect(theme.colors.categoricalFill).toEqual(expected);
    }
  });

  it('leaves host strokes in place under an authored fill palette alone', () => {
    const theme = resolveThemeScope({
      hostTheme: { '--oc-series-1': stroke },
      theme: { colors: { categoricalFill: ['#cccccc', { light: '#dddddd', dark: '#333333' }] } },
      darkMode: true,
    });
    expect(theme.colors.categorical).toEqual(replace(CATEGORICAL_PALETTE_DARK, 0, stroke));
    expect(theme.colors.categoricalFill).toEqual(['#cccccc', '#333333']);
  });

  it('keeps an explicit fill palette and an extended authored palette whole', () => {
    const strokes = Array.from({ length: 10 }, (_, i) => `#0000${(i + 10).toString(16)}`);
    const theme = resolveThemeScope({
      hostTheme: { '--oc-series-3': stroke },
      specTheme: { colors: { categorical: strokes, categoricalFill: ['#eeeeee'] } },
      darkMode: true,
    });
    expect(theme.colors.categorical).toEqual(strokes);
    expect(theme.colors.categoricalFill).toEqual(['#eeeeee']);
  });
});

describe('theme scope reference surface', () => {
  it('derives neutral ink and knockouts from the host surface without painting it', () => {
    const theme = resolveThemeScope({
      hostTheme: { '--oc-bg': '#f4f1ea', '--oc-text': '#1b2025' },
    });
    expect(theme.colors.background).toBe('transparent');
    expect(theme.colors.neutral.surface).toBe('#f4f1ea');
    expect(theme.colors.neutral[100]).toBe('#e7e4de');
    expect(theme.colors.annotationMarkerFill).toBe('#f4f1ea');
    expect(theme.colors.annotationPlate).toBe('#f4f1ea');
  });

  it('uses the host surface for dark mode and keeps transparency', () => {
    const theme = resolveThemeScope({
      hostTheme: { '--oc-bg': '#101418' },
      darkMode: true,
    });
    expect(theme.colors.background).toBe('transparent');
    expect(theme.colors.neutral.surface).toBe('#101418');
    expect(theme.colors.neutral[800]).toBe('#bdbfc0');
    expect(theme.isDark).toBe(true);
  });

  it('lets an opaque painted background win over the host surface', () => {
    const theme = resolveThemeScope({
      hostTheme: { '--oc-bg': '#101418' },
      specTheme: { colors: { background: '#fafafa', annotationPlate: '#ffffff' } },
    });
    expect(theme.colors.background).toBe('#fafafa');
    expect(theme.colors.neutral.surface).toBe('#fafafa');
    expect(theme.colors.annotationMarkerFill).toBe('#fafafa');
    expect(theme.colors.annotationPlate).toBe('#ffffff');
  });

  it('ignores a transparent host surface', () => {
    const theme = resolveThemeScope({ hostTheme: { '--oc-bg': 'transparent' } });
    expect(theme.colors.neutral).toEqual(resolveThemeScope({}).colors.neutral);
  });
});
