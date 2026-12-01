import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThemeConfig } from '../../types/spec';
import { adaptTheme } from '../dark-mode';
import { resolveTheme } from '../resolve';

const defaults = resolveTheme();

function resolveMalformed(sequential: unknown) {
  return resolveTheme({ colors: { sequential } } as unknown as ThemeConfig);
}

describe('malformed continuous ramps', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['a non-array ramp', { blue: 'oops' }],
    ['a null stop', { blue: [null] }],
    ['a half pair', { blue: [{ light: '#fff' }] }],
    ['a non-object ramp collection', 'oops'],
  ])('falls back to the default ramps for %s without throwing', (_label, sequential) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const theme = resolveMalformed(sequential);
    expect(theme.colors.sequential).toEqual(defaults.colors.sequential);
    expect(adaptTheme(theme).colors.sequential).toEqual(defaults.colors.sequential);
  });

  it('keeps valid stops, drops invalid ones, and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const theme = resolveMalformed({ mine: ['#111', null, { light: '#eef', dark: '#113' }] });
    expect(theme.colors.sequential.mine).toEqual(['#111', '#eef']);
    expect(adaptTheme(theme).colors.sequential.mine).toEqual(['#111', '#113']);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('colors.sequential.mine');
  });
});
