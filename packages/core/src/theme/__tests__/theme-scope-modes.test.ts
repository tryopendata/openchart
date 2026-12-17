import { describe, expect, it } from 'vitest';
import { ACHROMATIC_RAMP, CATEGORICAL_PALETTE_DARK } from '../../colors/palettes';
import type { HostThemeDefaults } from '../../styles/host-roles';
import type { ThemeConfig } from '../../types/spec';
import { adaptTheme } from '../dark-mode';
import { DEFAULT_THEME } from '../defaults';
import { broadsheet, essay, terminal } from '../presets';
import { resolveTheme } from '../resolve';
import { resolveThemeScope } from '../scope';

const host: HostThemeDefaults = {
  '--oc-text': '#314159',
  '--oc-series-1': '#124578',
  '--oc-gridline-zero': '#777777',
  '--oc-title-size': 32,
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

describe('theme scope modes', () => {
  it('uses effective publisher ink for a light headline unless the headline has its own ink', () => {
    const theme = { colors: { text: '#163848' } };
    const title = { chrome: { title: { color: '#722244' } } };
    expect(resolveThemeScope({ hostTheme: host }).chrome.title.color).toBe('#314159');
    expect(resolveThemeScope({ theme }).chrome.title.color).toBe('#163848');
    expect(resolveThemeScope({ hostTheme: host, theme }).chrome.title.color).toBe('#163848');
    expect(resolveThemeScope({ hostTheme: host, specTheme: title, theme }).chrome.title.color).toBe(
      '#722244',
    );
  });

  it('uses host values as given in dark mode and derives dependent ink from them', () => {
    const theme = resolveThemeScope({ hostTheme: host, darkMode: true });
    expect(theme.colors.text).toBe('#314159');
    expect(theme.chrome.title.color).toBe('#314159');
    expect(theme.colors.gridlineZero).toBe('#777777');
    expect(theme.colors.categorical).toEqual(['#124578', ...CATEGORICAL_PALETTE_DARK.slice(1)]);
    expect(theme.colors.gridline).toBe('rgba(255,255,255,0.06)');
  });

  it('gives the same result however often the mode toggles', () => {
    const scope = {
      hostTheme: host,
      specTheme: broadsheet,
      theme: { colors: { axis: '#555555' } },
    };
    const light = resolveThemeScope(scope);
    const dark = resolveThemeScope({ ...scope, darkMode: true });
    for (let i = 0; i < 3; i++) {
      expect(resolveThemeScope({ ...scope, darkMode: true })).toEqual(dark);
      expect(resolveThemeScope({ ...scope, darkMode: false })).toEqual(light);
    }
    expect(dark.colors.axis).toBe('#555555');
    expect(dark.colors.background).toBe('#12181f');
  });

  it('keeps typography but drops mode-specific host paint when adapting without a fresh snapshot', () => {
    for (const specTheme of [
      undefined,
      broadsheet,
      essay,
      terminal,
      { colors: { text: '#09090b' } },
    ]) {
      const scope = { hostTheme: { ...host, '--oc-bg': '#ffdddd' }, specTheme };
      expect(adaptTheme(resolveThemeScope(scope))).toEqual(
        resolveThemeScope({ specTheme, darkMode: true, hostTheme: { '--oc-title-size': 32 } }),
      );
    }
  });

  it('never adapts a dark theme a second time', () => {
    const dark = resolveThemeScope({ hostTheme: host, specTheme: essay, darkMode: true });
    expect(adaptTheme(dark)).toEqual(dark);
    expect(adaptTheme(adaptTheme(resolveTheme(essay)))).toEqual(adaptTheme(resolveTheme(essay)));
    const copy = { ...adaptTheme(resolveTheme({ colors: { background: '#ffffff' } })) };
    expect(adaptTheme(copy)).toEqual(copy);
  });

  it('keeps transparent paint and swaps light paint in dark mode', () => {
    expect(resolveThemeScope({ darkMode: true }).colors.background).toBe('transparent');
    const white = resolveThemeScope({
      specTheme: { colors: { background: '#ffffff' } },
      darkMode: true,
    });
    expect(white.colors.background).toBe(ACHROMATIC_RAMP.bg);
  });
});

describe('theme scope provenance', () => {
  it('keeps authored colors equal to the light defaults in dark mode', () => {
    const authored: ThemeConfig = {
      colors: { text: '#09090b', gridline: 'rgba(0,0,0,0.05)', annotationLabel: '#333333' },
      chrome: { subtitle: { color: '#71717a' } },
    };
    for (const theme of [
      resolveThemeScope({ specTheme: authored, darkMode: true }),
      adaptTheme(resolveTheme(authored)),
      adaptTheme({ ...resolveTheme(authored) }),
    ]) {
      expect(theme.colors.text).toBe('#09090b');
      expect(theme.colors.gridline).toBe('rgba(0,0,0,0.05)');
      expect(theme.colors.annotationLabel).toBe('#333333');
      expect(theme.chrome.subtitle.color).toBe('#71717a');
      // Unauthored neighbours still take their dark defaults.
      expect(theme.colors.axis).toBe('#a1a1aa');
      expect(theme.chrome.source.color).toBe('#a1a1aa');
    }
  });

  it('selects nested pairs by mode and keeps their sibling leaves from lower sources', () => {
    const specTheme: ThemeConfig = {
      chrome: { title: { fontSize: 30, color: '#111111' } },
      colors: { sequential: { heat: ['#ffeeee', '#aa0000'] } },
      rule: { width: 60 },
    };
    const theme: ThemeConfig = {
      chrome: { title: { color: { light: '#222222', dark: '#eeeeee' } } },
      colors: { sequential: { heat: [{ light: '#fff0f0', dark: '#300000' }, '#cc0000'] } },
    };
    const dark = resolveThemeScope({ specTheme, theme, darkMode: true });
    expect(dark.chrome.title).toMatchObject({ fontSize: 30, color: '#eeeeee' });
    expect(dark.colors.sequential.heat).toEqual(['#300000', '#cc0000']);
    expect(dark.rule).toEqual({ color: ACHROMATIC_RAMP.fg, width: 60, thickness: 3 });
    const light = resolveThemeScope({ specTheme, theme });
    expect(light.chrome.title.color).toBe('#222222');
    expect(light.rule).toEqual({ color: '#09090b', width: 60, thickness: 3 });
    expect(light._authored?.chrome?.title).toEqual({
      fontSize: 30,
      color: theme.chrome?.title?.color,
    });
    expect(light._tokenPairs).toEqual({
      'chrome.title.color': { light: '#222222', dark: '#eeeeee' },
    });
  });

  it('records only authored leaves as authored, never host ones', () => {
    const theme = resolveThemeScope({
      hostTheme: host,
      specTheme: { colors: { axis: '#555555' } },
    });
    expect(theme._authored).toEqual({ colors: { axis: '#555555' } });
    expect(resolveThemeScope({ hostTheme: host })._authored).toBeUndefined();
  });
});

describe('theme scope rebuilds from current sources', () => {
  it('drops a removed option, host value or locale instead of keeping the last result', () => {
    const specTheme = { colors: { text: '#204060' }, fonts: { sizes: { title: 30 } } };
    resolveThemeScope({
      specTheme,
      theme: { colors: { text: '#ff0000' } },
      hostTheme: host,
      locale: 'fr-FR',
    });
    const fresh = resolveThemeScope({ specTheme });
    expect(fresh.colors.text).toBe('#204060');
    expect(fresh.colors.categorical[0]).toBe('#0a879e');
    expect(fresh.chrome.title.fontSize).toBe(30);
    expect(fresh.locale).toBe('en-US');
  });

  it('honours null clears and zero, and ignores undefined', () => {
    const theme = resolveThemeScope({
      hostTheme: { '--oc-border-radius': 6 },
      specTheme: { ...broadsheet, spacing: { padding: 12, chromeGap: 8 } },
      theme: { rule: null, spacing: { padding: 0, chromeGap: undefined }, borderRadius: 0 },
    });
    expect(theme.rule).toBeNull();
    expect(theme.spacing.padding).toBe(0);
    expect(theme.spacing.chromeGap).toBe(8);
    expect(theme.borderRadius).toBe(0);
    expect(resolveThemeScope({ hostTheme: { '--oc-border-radius': 0 } }).borderRadius).toBe(0);
  });

  it('leaves every input untouched', () => {
    const specTheme = deepFreeze(structuredClone(broadsheet));
    const theme = deepFreeze({ colors: ['#aa0000'], chrome: { title: { fontSize: 20 } } });
    const hostTheme = deepFreeze({ ...host });
    const before = structuredClone({ specTheme, theme, hostTheme, DEFAULT_THEME });
    for (const darkMode of [false, true]) {
      const resolved = resolveThemeScope({ specTheme, theme, hostTheme, darkMode });
      expect(adaptTheme(resolved)).toEqual(
        resolveThemeScope({
          specTheme,
          theme,
          hostTheme: darkMode ? hostTheme : { '--oc-title-size': 32 },
          darkMode: true,
        }),
      );
    }
    expect({ specTheme, theme, hostTheme, DEFAULT_THEME }).toEqual(before);
  });
});

describe('public resolveTheme and adaptTheme', () => {
  it('keeps the custom base and its own colors in dark mode', () => {
    const base = {
      ...DEFAULT_THEME,
      colors: { ...DEFAULT_THEME.colors, text: '#123456', axis: '#654321' },
    };
    const theme = resolveTheme({ colors: { gridline: '#dddddd' } }, base);
    expect(theme.colors).toMatchObject({ text: '#123456', axis: '#654321', gridline: '#dddddd' });
    expect(adaptTheme(theme).colors).toMatchObject({
      text: '#123456',
      axis: '#654321',
      gridline: '#dddddd',
    });
  });

  it('lets a base rule colored like the authored text follow that text into dark mode', () => {
    const base = { ...DEFAULT_THEME, rule: { color: '#aa0000', width: 40, thickness: 3 } };
    const config = { colors: { text: { light: '#aa0000', dark: '#ffaaaa' } }, rule: { width: 50 } };
    expect(resolveTheme(config, base).rule).toEqual({ color: '#aa0000', width: 50, thickness: 3 });
    expect(adaptTheme(resolveTheme(config, base)).rule?.color).toBe('#ffaaaa');
    expect(resolveTheme({ rule: { width: 50 } }, base).rule?.color).toBe('#aa0000');
    expect(adaptTheme(resolveTheme({ rule: { width: 50 } }, base)).rule?.color).toBe('#aa0000');
  });

  it('derives authored dark-canvas chrome from the final text in dark mode', () => {
    // v9 kept the light pass's ink (#2d2d2e, dark on dark); the dark pass now
    // derives from the final text, as the light pass does for its own text.
    const canvas = { colors: { background: '#111111' } };
    expect(resolveTheme(canvas).chrome.subtitle.color).toBe('#2d2d2e');
    const dark = resolveThemeScope({ specTheme: canvas, darkMode: true });
    expect(dark.colors.text).toBe(ACHROMATIC_RAMP.fg);
    expect(dark.chrome.title.color).toBe(ACHROMATIC_RAMP.fg);
    expect(dark.chrome.subtitle.color).toBe('#d3d4d4');
    expect(dark.chrome.source.color).toBe('#bcbcbc');
    expect(adaptTheme(resolveTheme(terminal)).chrome.subtitle.color).toBe('#c7ccd1');
  });

  it('adapts a copied theme from its values the way v9 did', () => {
    for (const config of [
      undefined,
      essay,
      broadsheet,
      { colors: { text: 'red', rule: undefined } },
    ]) {
      const original = resolveTheme(config as ThemeConfig);
      expect(adaptTheme({ ...original })).toEqual(adaptTheme(original));
    }
  });
});
