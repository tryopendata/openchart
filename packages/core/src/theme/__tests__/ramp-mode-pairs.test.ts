import { describe, expect, it } from 'vitest';
import { adaptTheme } from '../dark-mode';
import { DEFAULT_THEME } from '../defaults';
import { resolveTheme } from '../resolve';
import { resolveThemeScope } from '../scope';

describe('continuous palette mode pairs', () => {
  it.each([
    'sequential',
    'diverging',
  ] as const)('resolves %s stops by mode and preserves dotted names', (kind) => {
    const theme = resolveTheme({
      colors: { [kind]: { 'one.two': [{ light: '#eef', dark: '#113' }, '#00f'], one: ['#abc'] } },
    });
    const defaults = resolveTheme();
    const darkDefaults = adaptTheme(defaults);
    const other = kind === 'sequential' ? 'diverging' : 'sequential';
    const dark = adaptTheme(theme);
    expect(theme.colors[kind]).toEqual({
      ...defaults.colors[kind],
      'one.two': ['#eef', '#00f'],
      one: ['#abc'],
    });
    expect(dark.colors[kind]).toEqual({
      ...darkDefaults.colors[kind],
      'one.two': ['#113', '#00f'],
      one: ['#abc'],
    });
    expect(theme.colors[other]).toEqual(defaults.colors[other]);
    expect(dark.colors[other]).toEqual(darkDefaults.colors[other]);
  });
  it('swaps only the built-in blue ramp in dark mode', () => {
    const theme = resolveTheme();
    const dark = adaptTheme(theme);
    expect(theme.colors.sequential.blue).toEqual([
      '#e2eff5',
      '#b7d8ea',
      '#84bbd9',
      '#509bc5',
      '#2176a9',
      '#08456e',
    ]);
    expect(dark.colors.sequential).toEqual({
      ...theme.colors.sequential,
      blue: ['#d4e9f5', '#afd6ee', '#84bbdb', '#5095be', '#367da9', '#1d6591'],
    });
    expect(dark.colors.diverging).toEqual(theme.colors.diverging);
    expect(resolveThemeScope({ darkMode: true }).colors.sequential).toEqual(dark.colors.sequential);
  });

  it('keeps an authored blue ramp in dark mode, even one copied from the light default', () => {
    const copied = [...resolveTheme().colors.sequential.blue];
    for (const blue of [copied, ['#aaaaaa', '#000000']]) {
      const config = { colors: { sequential: { blue } } };
      expect(adaptTheme(resolveTheme(config)).colors.sequential.blue).toEqual(blue);
      expect(resolveThemeScope({ theme: config, darkMode: true }).colors.sequential.blue).toEqual(
        blue,
      );
    }
    expect(copied).toEqual(resolveTheme().colors.sequential.blue);
  });
  it('keeps a custom base blue ramp in dark mode and leaves the base untouched', () => {
    const blue = ['#eeeeee', '#111111'];
    const base = {
      ...DEFAULT_THEME,
      colors: { ...DEFAULT_THEME.colors, sequential: { ...DEFAULT_THEME.colors.sequential, blue } },
    };
    expect(adaptTheme(resolveTheme(undefined, base)).colors.sequential.blue).toEqual(blue);
    expect(base.colors.sequential.blue).toBe(blue);
    expect(DEFAULT_THEME.colors.sequential.blue[0]).toBe('#e2eff5');
  });
});
