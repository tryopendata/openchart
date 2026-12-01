import { describe, expect, it } from 'vitest';
import { adaptTheme } from '../dark-mode';
import { resolveTheme } from '../resolve';

describe('continuous palette mode pairs', () => {
  it.each([
    'sequential',
    'diverging',
  ] as const)('resolves %s stops by mode and preserves dotted names', (kind) => {
    const theme = resolveTheme({
      colors: { [kind]: { 'one.two': [{ light: '#eef', dark: '#113' }, '#00f'], one: ['#abc'] } },
    });
    const defaults = resolveTheme();
    const other = kind === 'sequential' ? 'diverging' : 'sequential';
    const dark = adaptTheme(theme);
    expect(theme.colors[kind]).toEqual({
      ...defaults.colors[kind],
      'one.two': ['#eef', '#00f'],
      one: ['#abc'],
    });
    expect(dark.colors[kind]).toEqual({
      ...defaults.colors[kind],
      'one.two': ['#113', '#00f'],
      one: ['#abc'],
    });
    expect(theme.colors[other]).toEqual(defaults.colors[other]);
    expect(dark.colors[other]).toEqual(defaults.colors[other]);
  });
  it('keeps built-in ramps unchanged in dark mode', () => {
    const theme = resolveTheme();
    const dark = adaptTheme(theme);
    expect(dark.colors.sequential).toEqual(theme.colors.sequential);
    expect(dark.colors.diverging).toEqual(theme.colors.diverging);
  });
});
