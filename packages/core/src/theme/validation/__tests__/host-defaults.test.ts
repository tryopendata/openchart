/**
 * A host snapshot carries concrete values for the selected mode, keyed by the
 * registry's CSS names. Every registered role accepts the v9 default of its
 * typed leaf in both modes, refuses expressions and unsafe declarations, and
 * shares its typed path and bounds with the authored theme check.
 */

import { describe, expect, expectTypeOf, it } from 'vitest';
import { HOST_ROLES, type HostRole, type HostThemeDefaults } from '../../../styles/host-roles';
import { THEME_ROLES } from '../../../styles/theme-role-catalog';
import { adaptTheme } from '../../dark-mode';
import { resolveTheme } from '../../resolve';
import { checkHostDefaults, checkThemeOverrides } from '../index';

const ROLES = Object.entries(HOST_ROLES as Record<string, HostRole>);
const MODES = { light: resolveTheme(), dark: adaptTheme(resolveTheme()) };

/** Where the resolved theme keeps a role's default: its registry mirror, else its typed path. */
function typedDefault(theme: (typeof MODES)['light'], name: string): unknown {
  const def = THEME_ROLES.find((role) => role.name === name);
  const path = def?.resolved ?? def?.path ?? [];
  // Relative tracking scales with the actual role size. A host snapshot supplies px.
  if (name === '--oc-title-tracking') return -0.022 * theme.chrome.title.fontSize;
  if (name === '--oc-eyebrow-tracking') return 0.08 * theme.chrome.eyebrow.fontSize;
  return path.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], theme);
}

/** An input of the right type that no role of this kind may accept. */
const INVALID: Record<HostRole['kind'], unknown[]> = {
  color: ['var(--brand)', 'color-mix(in srgb, red, blue)', 'not-a-color', 'rgb(300 0 0)', '', 12],
  surface: ['transparent', 'rgba(255, 255, 255, 0.5)', 'var(--paper)', '#fff0'],
  family: ['var(--font-sans)', '"Inter', 'Inter, url(x.woff)', 'Inter;}</style>', ''],
  length: ['2rem', '24px', Number.NaN, Number.POSITIVE_INFINITY, null],
  weight: ['bold', 0, 1001, Number.NaN],
  number: ['1', Number.NaN],
};

const UNSAFE = 'red; background: url(https://unsafe.invalid)';

describe.each(Object.entries(MODES))('host roles in %s mode', (_mode, theme) => {
  it.each(ROLES)('%s accepts its own v9 default', (name) => {
    const value = typedDefault(theme, name);
    expect(value, `${name} has a typed default`).not.toBeUndefined();
    expect(checkHostDefaults({ [name]: value }, '/hostTheme')).toEqual({
      value: { [name]: value },
      issues: [],
    });
  });
});

describe.each(ROLES)('host role %s', (name, role) => {
  it('rejects values outside its kind and bounds, keeping a valid sibling', () => {
    const sibling = name === '--oc-text' ? { '--oc-gridline': '#ddd' } : { '--oc-text': '#111' };
    const bad = [...INVALID[role.kind], UNSAFE];
    if (role.max !== undefined) bad.push(role.max + 1, role.min! - 1);
    for (const value of bad) {
      const input = { [name]: value, ...sibling };
      const result = checkHostDefaults(input, '/hostTheme');
      expect(result.value, `${name}: ${String(value)}`).toEqual(sibling);
      expect(result.issues.map((issue) => issue.path)).toEqual([`/hostTheme/${name}`]);
      expect(result.issues[0].suggestion).not.toBe('');
    }
  });

  it('names a typed leaf the authored theme check accepts and bounds the same way', () => {
    if (role.path.length === 0) return; // The reference surface has no authored leaf.
    const authored = (value: unknown) => {
      // A palette slot is checked inside a full palette, as authors write it.
      const slot = role.path.at(-1);
      const keys = typeof slot === 'number' ? role.path.slice(0, -1) : role.path;
      const leaf =
        typeof slot === 'number'
          ? Object.assign(MODES.light.colors[keys[1] as 'categorical'].slice(), { [slot]: value })
          : value;
      const theme = keys.reduceRight<unknown>((inner, key) => ({ [key]: inner }), leaf);
      return checkThemeOverrides(theme, '/theme').issues.map((issue) => issue.path);
    };
    const pointer = `/theme/${role.path.join('/')}`;
    expect(typedDefault(MODES.light, name), `${name} has a typed default`).not.toBeUndefined();
    expect(authored(typedDefault(MODES.light, name))).toEqual([]);
    expect(authored(UNSAFE)).toEqual([pointer]);
    if (role.min !== undefined) expect(authored(role.min)).toEqual([]);
    if (role.max !== undefined) {
      expect(authored(role.max)).toEqual([]);
      expect(authored(role.max + 1)).toEqual([pointer]);
    }
  });
});

describe('host snapshot structure', () => {
  it('types each registered name by kind, with no string index', () => {
    expectTypeOf<HostThemeDefaults['--oc-series-1-fill']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<HostThemeDefaults['--oc-axis-tick-size']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<keyof HostThemeDefaults>().toEqualTypeOf<keyof typeof HOST_ROLES>();
    expect(checkHostDefaults({ '--oc-unknown': '#000' }, '/hostTheme').value).toEqual({});
  });

  it('allows a transparent stroke while keeping the reference surface opaque', () => {
    const clear = { '--oc-gridline': 'rgba(0, 0, 0, 0)', '--oc-axis': 'transparent' };
    const result = checkHostDefaults({ ...clear, '--oc-bg': 'transparent' }, '/hostTheme');
    expect(result.value).toEqual(clear);
    expect(result.issues.map((issue) => issue.path)).toEqual(['/hostTheme/--oc-bg']);
  });

  it('rejects unknown names and prototype keys without throwing', () => {
    const input = JSON.parse(
      '{"__proto__": "#000", "--oc-txt": "#111", "--oc-text": "#222", "--oc-title-size": 0}',
    );
    const result = checkHostDefaults(input, '/hostTheme');
    expect(result.value).toEqual({ '--oc-text': '#222' });
    expect(result.issues.map((issue) => issue.path).sort()).toEqual([
      '/hostTheme/--oc-title-size',
      '/hostTheme/--oc-txt',
      '/hostTheme/__proto__',
    ]);
  });

  it('accepts explicit zero spacing and returns the input itself when clean', () => {
    const input = {
      '--oc-endpoint-column-gap': 0,
      '--oc-border-radius': 0,
      '--oc-series-2-fill': 'rgba(1, 2, 3, 0.5)',
    };
    const result = checkHostDefaults(input, '/hostTheme');
    expect(result).toEqual({ value: input, issues: [] });
    expect(result.value).toBe(input);
  });

  it('reports a snapshot that is not an object at its root', () => {
    for (const input of [null, '#fff', ['#fff']]) {
      const result = checkHostDefaults(input, '/hostTheme');
      expect(result.value).toBeUndefined();
      expect(result.issues.map((issue) => issue.path)).toEqual(['/hostTheme']);
    }
  });
});
