/**
 * The CSS token defaults and the JS theme are two halves of one design system,
 * and they have drifted apart before (weights 590/450 in CSS vs 590/450/550 in
 * the theme, `--oc-positive` at #10b981 against a theme positive of #16a34a,
 * `--oc-axis` carrying a hairline while `theme.colors.axis` carried tick ink).
 *
 * This test is the thing that stops it recurring: every token that has a theme
 * counterpart must equal it in both modes.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { color } from 'd3-color';
import { describe, expect, it } from 'vitest';
import { adaptTheme } from '../../theme/dark-mode';
import { DEFAULT_THEME } from '../../theme/defaults';
import { resolveTheme } from '../../theme/resolve';
import { HOST_ROLES } from '../host-roles';
import { THEME_ROLES } from '../theme-role-catalog';
import { CSS_TOKENS, cssTokenDefault } from '../token-definitions';
import { CSS_TOKEN_NAMES } from '../token-runtime';

/** `rgba(0, 0, 0, 0.08)` and `rgba(0,0,0,0.08)` are the same color. */
const norm = (v: string) => v.replace(/\s+/g, '').toLowerCase();

const light = resolveTheme();
const dark = adaptTheme(resolveTheme());

describe('CSS token / theme parity', () => {
  it('semantic colors match in both modes', () => {
    expect(norm(cssTokenDefault('--oc-positive', 'light'))).toBe(norm(light.colors.positive));
    expect(norm(cssTokenDefault('--oc-positive', 'dark'))).toBe(norm(dark.colors.positive));
    expect(norm(cssTokenDefault('--oc-negative', 'light'))).toBe(norm(light.colors.negative));
    expect(norm(cssTokenDefault('--oc-negative', 'dark'))).toBe(norm(dark.colors.negative));
  });

  it('gridline matches the theme gridline', () => {
    expect(norm(cssTokenDefault('--oc-gridline', 'light'))).toBe(norm(light.colors.gridline));
    expect(norm(cssTokenDefault('--oc-gridline', 'dark'))).toBe(norm(dark.colors.gridline));
  });

  it('--oc-axis is the hairline, not the tick-label ink', () => {
    expect(norm(cssTokenDefault('--oc-axis', 'light'))).toBe(norm(light.colors.hairline));
    expect(norm(cssTokenDefault('--oc-axis', 'dark'))).toBe(norm(dark.colors.hairline));
    // The regression this guards: axis used to be stamped from colors.axis.
    expect(norm(cssTokenDefault('--oc-axis', 'light'))).not.toBe(norm(light.colors.axis));
  });

  it('chrome weights match the one 400/500/600/700 ladder', () => {
    expect(cssTokenDefault('--oc-title-weight', 'light')).toBe(
      String(DEFAULT_THEME.chrome.title.fontWeight),
    );
    expect(cssTokenDefault('--oc-subtitle-weight', 'light')).toBe(
      String(DEFAULT_THEME.chrome.subtitle.fontWeight),
    );
    expect(cssTokenDefault('--oc-source-weight', 'light')).toBe(
      String(DEFAULT_THEME.chrome.source.fontWeight),
    );
    expect(cssTokenDefault('--oc-eyebrow-weight', 'light')).toBe(
      String(DEFAULT_THEME.chrome.eyebrow.fontWeight),
    );
  });

  it('border radius matches the theme', () => {
    expect(cssTokenDefault('--oc-border-radius', 'light')).toBe(`${DEFAULT_THEME.borderRadius}px`);
  });

  it('the neutral ramp matches the gray tokens in both modes', () => {
    for (const [mode, theme] of [
      ['light', light],
      ['dark', dark],
    ] as const) {
      const n = theme.colors.neutral;
      expect(cssTokenDefault('--oc-gray-100', mode)).toBe(n[100]);
      expect(cssTokenDefault('--oc-gray-200', mode)).toBe(n[200]);
      expect(cssTokenDefault('--oc-gray-300', mode)).toBe(n[300]);
      expect(cssTokenDefault('--oc-gray-400', mode)).toBe(n[400]);
      expect(cssTokenDefault('--oc-gray-600', mode)).toBe(n[600]);
      expect(cssTokenDefault('--oc-gray-800', mode)).toBe(n[800]);
      expect(cssTokenDefault('--oc-text-secondary', mode)).toBe(n.secondary);
      expect(cssTokenDefault('--oc-text-faint', mode)).toBe(n.faint);
      expect(cssTokenDefault('--oc-border', mode)).toBe(n.border);
      expect(cssTokenDefault('--oc-bg', mode)).toBe(n.surface);
    }
  });

  it('an opaque custom surface derives its own ramp instead of the static one', () => {
    // The default background is transparent, so the ramp falls back to the
    // static tokens (which is what makes the parity above exact). A theme with
    // a real surface derives grays from its own text/background pair.
    const warm = resolveTheme({ colors: { background: '#fffdf9', text: '#171513' } });
    expect(warm.colors.neutral[600]).not.toBe(cssTokenDefault('--oc-gray-600', 'light'));
    expect(warm.colors.neutral.secondary).toBe(warm.colors.neutral[800]);
  });

  it('surface is the theme background whenever that background paints', () => {
    const warm = resolveTheme({ colors: { background: '#fffdf9', text: '#171513' } });
    expect(warm.colors.neutral.surface).toBe('#fffdf9');
    // Transparent themes take the mode's canvas token instead.
    expect(light.colors.neutral.surface).toBe(cssTokenDefault('--oc-bg', 'light'));
    expect(dark.colors.neutral.surface).toBe(cssTokenDefault('--oc-bg', 'dark'));
  });
});

it('annotation tokens preserve both legacy modes and authored pairs', () => {
  const names = [
    'annotationLabel',
    'annotationMuted',
    'annotationLeader',
    'annotationRule',
    'annotationRangeFill',
    'annotationMarkerFill',
    'annotationPlate',
  ] as const;
  const colors = Object.fromEntries(
    names.map((name) => [name, { light: '#123456', dark: '#abcdef' }]),
  );
  const custom = resolveTheme({ colors });
  for (const name of names) {
    const css = `--oc-${name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
    expect(cssTokenDefault(css, 'light')).toBe(light.colors[name]);
    expect(cssTokenDefault(css, 'dark')).toBe(dark.colors[name]);
    expect(custom.colors[name]).toBe('#123456');
    expect(adaptTheme(custom).colors[name]).toBe('#abcdef');
  }
});

it('emits every registered dark token in the generated stylesheet', () => {
  const css = readFileSync(new URL('../dark.css', import.meta.url), 'utf8');
  expect(CSS_TOKENS.filter((token) => token.dark !== undefined).length).toBeGreaterThan(0);
  for (const token of CSS_TOKENS) {
    if (token.dark === undefined) continue;
    const output = token.name.replace('--oc-', '--_oc-');
    expect(css.replace(/\s+/g, '')).toContain(
      `${output}: var(${token.name}, ${token.dark});`.replace(/\s+/g, ''),
    );
    expect(css).not.toContain(`${token.name}:`);
  }
});

describe('runtime token defaults', () => {
  it('return the public catalog value in both modes for every token', () => {
    for (const token of CSS_TOKENS) {
      expect(cssTokenDefault(token.name, 'light'), token.name).toBe(token.light);
      // A token the catalog gives no dark value keeps its light value in dark mode.
      expect(cssTokenDefault(token.name, 'dark'), token.name).toBe(token.dark ?? token.light);
    }
    expect(cssTokenDefault('--oc-title-size', 'dark')).toBe('26px');
  });

  it('name every catalog token in catalog order', () => {
    expect(CSS_TOKEN_NAMES).toEqual(CSS_TOKENS.map((token) => token.name));
  });

  it('reject names outside the catalog', () => {
    expect(() => cssTokenDefault('--oc-missing', 'light')).toThrow(
      'Unknown CSS token: --oc-missing',
    );
    expect(() => cssTokenDefault('constructor', 'dark')).toThrow('Unknown CSS token: constructor');
  });
});

/** Equal as text, or as the same sRGB color (`rgba(0,0,0,0.40)` and `rgba(0, 0, 0, 0.4)`). */
function sameValue(a: string, b: string): boolean {
  if (norm(a) === norm(b)) return true;
  const [left, right] = [color(a), color(b)];
  return !!left && !!right && left.formatRgb() === right.formatRgb();
}

describe('theme role registry', () => {
  const tokens = new Map(CSS_TOKENS.map((token) => [token.name, token]));
  const roles = new Map(THEME_ROLES.map((role) => [role.name, role]));
  const packages = new URL('../../../../', import.meta.url);
  const at = (node: unknown, path: readonly (string | number)[]) =>
    path.reduce<unknown>(
      (value, key) => (value as Record<string, unknown> | undefined)?.[key],
      node,
    );

  it('classifies every public token exactly once', () => {
    expect(roles.size).toBe(THEME_ROLES.length);
    expect(CSS_TOKENS.filter((token) => !roles.has(token.name)).map((token) => token.name)).toEqual(
      [],
    );
  });

  it('gives each shared role a kind and each numeric kind its bounds', () => {
    for (const role of THEME_ROLES) {
      const numeric = role.kind === 'length' || role.kind === 'weight' || role.kind === 'number';
      expect([role.name, role.role === 'shared'], role.name).toEqual([
        role.name,
        role.path !== undefined && role.kind !== undefined,
      ]);
      expect([role.name, role.bounds !== undefined], role.name).toEqual([role.name, numeric]);
    }
  });

  it('keeps every stylesheet default equal to the resolved theme in both modes', () => {
    const mismatches: string[] = [];
    for (const role of THEME_ROLES) {
      const path = role.resolved ?? (role.path?.length ? role.path : undefined);
      if (!path || !tokens.has(role.name)) continue;
      for (const [mode, theme] of [
        ['light', light],
        ['dark', dark],
      ] as const) {
        const expected =
          path.at(-1) === 'letterSpacing'
            ? path[1] === 'title'
              ? '-0.022em'
              : '0.08em'
            : `${at(theme, path)}${role.kind === 'length' ? 'px' : ''}`;
        const actual = cssTokenDefault(role.name, mode);
        if (sameValue(actual, expected)) continue;
        mismatches.push(`${role.name} ${mode}: ${actual} != ${expected}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('names typed paths the published ThemeConfig schema declares', () => {
    const schema = JSON.parse(
      readFileSync(new URL('core/schema/chart.schema.json', packages), 'utf8'),
    );
    const definitions = schema.definitions as Record<string, Record<string, unknown>>;
    const follow = (node: Record<string, unknown>): Record<string, unknown>[] => {
      if (typeof node.$ref === 'string') return follow(definitions[node.$ref.split('/').at(-1)!]);
      const options = (node.anyOf as Record<string, unknown>[] | undefined) ?? [node];
      return options.flatMap((option) => (option.$ref ? follow(option) : [option]));
    };
    const declares = (path: readonly (string | number)[]) =>
      path.reduce<Record<string, unknown>[]>(
        (nodes, key) =>
          nodes.flatMap(follow).flatMap((node) => {
            const next =
              typeof key === 'number'
                ? node.items
                : (node.properties as Record<string, unknown> | undefined)?.[key];
            return next ? [next as Record<string, unknown>] : [];
          }),
        [definitions.ThemeConfig],
      ).length > 0;
    const shared = THEME_ROLES.filter((role) => role.role === 'shared' && role.path!.length > 0);
    expect(shared.filter((role) => !declares(role.path!)).map((role) => role.name)).toEqual([]);
  });

  it('projects exactly the shared roles into HOST_ROLES', () => {
    const projected = THEME_ROLES.filter((role) => role.role === 'shared').map((role) => [
      role.name,
      {
        kind: role.kind,
        path: role.path,
        ...(role.bounds ? { min: role.bounds.min, max: role.bounds.max } : {}),
      },
    ]);
    expect(Object.entries(HOST_ROLES)).toEqual(projected);
  });

  it('never gives an input-only role a stylesheet default on visualization roots', () => {
    const css = readFileSync(new URL('../tokens.css', import.meta.url), 'utf8');
    for (const role of THEME_ROLES.filter((entry) => !tokens.has(entry.name))) {
      expect(role.role, role.name).toBe('shared');
      expect(css).not.toContain(`${role.name}:`);
    }
  });

  it('uses effective variables for live CSS and renderer paint, including generated animation', () => {
    const inputs = new Set(
      THEME_ROLES.filter((role) => role.role !== 'motion').map((role) => role.name),
    );
    const stale: string[] = [];
    for (const folder of ['core/src/styles/', 'vanilla/src/']) {
      const root = new URL(folder, packages);
      for (const path of readdirSync(root, { recursive: true })) {
        const file = path.replaceAll('\\', '/');
        if (folder.startsWith('core')) {
          if (!file.endsWith('.css') || ['tokens.css', 'dark.css'].includes(file)) continue;
        } else {
          if (!file.endsWith('.ts') || file.includes('__') || file.endsWith('.test.ts')) continue;
          // Standalone files embed their own variables and have no live CSS.
          if (
            [
              'race/static-svg.ts',
              'race/theme-rules.ts',
              'theme-style-block.ts',
              'settled-export.ts',
              'static-paint.ts',
            ].includes(file)
          )
            continue;
        }
        const body = readFileSync(new URL(file, root), 'utf8')
          .replace("if (!ctx.interactive) return 'var(--oc-bg, #fff)';", '')
          .replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
        for (const [, name] of body.matchAll(/var\(\s*(--oc-[\w-]+)/g)) {
          if (inputs.has(name)) stale.push(`${folder}${file} reads ${name}`);
        }
      }
    }
    expect(stale).toEqual([]);
  });

  it('lists consumers that exist and read the role or its typed leaf', () => {
    const stale: string[] = [];
    for (const role of THEME_ROLES) {
      const leaf = [...(role.path ?? []), ...(role.resolved ?? [])]
        .filter((key) => typeof key === 'string')
        .at(-1);
      for (const file of role.consumers) {
        const source = readFileSync(new URL(file, packages), 'utf8');
        const effective = role.name.replace('--oc-', '--_oc-');
        if (
          !source.includes(role.name) &&
          !source.includes(effective) &&
          !(leaf && source.includes(leaf))
        )
          stale.push(`${role.name} in ${file}`);
      }
    }
    expect(stale).toEqual([]);
  });
});
