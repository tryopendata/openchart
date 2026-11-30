import { describe, expect, it } from 'vitest';
import { adaptTheme } from '../dark-mode';
import { terminal } from '../presets';
import { resolveTheme } from '../resolve';

describe('muted highlight color', () => {
  it('defaults to the existing highlight gray in light mode', () => {
    expect(resolveTheme().colors.muted).toBe('#d4d4d8');
  });

  it('defaults to the neutral faint foreground in dark mode', () => {
    expect(adaptTheme(resolveTheme()).colors.muted).toBe('#52525b');
  });

  it('uses the dark default when the background automatically selects dark mode', () => {
    const theme = resolveTheme(terminal);
    expect(theme.isDark).toBe(true);
    expect(theme.colors.muted).toBe('#52525b');
  });

  it.each(['#eeeeee', '#d4d4d8'])('preserves authored %s in both modes', (muted) => {
    const theme = resolveTheme({ colors: { muted } });
    expect(theme.colors.muted).toBe(muted);
    expect(adaptTheme(theme).colors.muted).toBe(muted);
    expect(resolveTheme({ colors: { background: '#111111', muted } }).colors.muted).toBe(muted);
  });

  it('resolves the authored light and dark pair', () => {
    const theme = resolveTheme({ colors: { muted: { light: '#eeeeee', dark: '#444444' } } });
    expect(theme.colors.muted).toBe('#eeeeee');
    expect(adaptTheme(theme).colors.muted).toBe('#444444');
  });
});
