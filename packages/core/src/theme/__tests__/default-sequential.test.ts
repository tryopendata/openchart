import { describe, expect, it } from 'vitest';
import { adaptTheme } from '../dark-mode';
import { mergeThemeConfig } from '../merge';
import { resolveTheme } from '../resolve';

describe('default sequential ramp', () => {
  it('resolves a named ramp after merging authored themes and keeps its key in dark mode', () => {
    const config = mergeThemeConfig(
      { colors: { sequential: { ocean: [{ light: '#eef', dark: '#113' }, '#00f'] } } },
      { colors: { defaultSequential: 'ocean' } },
    );
    const light = resolveTheme(config);
    const dark = adaptTheme(light);
    expect(light.colors.defaultSequential).toBe('ocean');
    expect(light.colors.sequential[light.colors.defaultSequential]).toEqual(['#eef', '#00f']);
    expect(dark.colors.defaultSequential).toBe('ocean');
    expect(dark.colors.sequential[dark.colors.defaultSequential]).toEqual(['#113', '#00f']);
  });

  it.each([
    'missing',
    '',
    '__proto__',
    'toString',
    null,
    7,
    {},
    [],
  ])('falls back to the first ramp for an invalid default %j', (name) => {
    const config = {
      colors: { defaultSequential: 'ocean', sequential: { ocean: ['#fff', '#000'] } },
    };
    Reflect.set(config.colors, 'defaultSequential', name);
    const theme = resolveTheme(config);
    expect(theme.colors.defaultSequential).toBe(Object.keys(theme.colors.sequential)[0]);
    expect(theme.colors.sequential[theme.colors.defaultSequential]).toEqual(
      Object.values(theme.colors.sequential)[0],
    );
  });

  it('keeps the first ramp when no default is authored', () => {
    const theme = resolveTheme({ colors: { sequential: { ocean: ['#fff', '#000'] } } });
    expect(theme.colors.defaultSequential).toBe(Object.keys(theme.colors.sequential)[0]);
  });
});
