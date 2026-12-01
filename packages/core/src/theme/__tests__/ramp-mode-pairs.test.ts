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
    expect(theme.colors[kind]['one.two']).toEqual(['#eef', '#00f']);
    expect(adaptTheme(theme).colors[kind]['one.two']).toEqual(['#113', '#00f']);
    expect(adaptTheme(theme).colors[kind].one).toEqual(['#abc']);
  });
  it('keeps built-in ramps unchanged in dark mode', () => {
    const theme = resolveTheme();
    const dark = adaptTheme(theme);
    expect(dark.colors.sequential).toEqual(theme.colors.sequential);
    expect(dark.colors.diverging).toEqual(theme.colors.diverging);
  });
});
