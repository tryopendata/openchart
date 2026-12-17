#!/usr/bin/env node
/**
 * Generate tokens.css, dark.css and the runtime token defaults from the
 * single source of truth in packages/core/src/styles/token-catalog.ts.
 * The runtime defaults (token-defaults.generated.ts) carry names and values
 * only, with easing values rebuilt from their curves, so lookups never bundle
 * the catalog's documentation.
 *
 * The theme role registry (theme-role-catalog.ts) produces two more files:
 * the compact host role table (host-roles.generated.ts) and the reference
 * table in docs/theme-roles.md.
 *
 * Run with bun (imports TS source directly, no build needed):
 *   bun scripts/generate-css-tokens.mjs
 *
 * Pass --check to fail (exit 1) if the committed files differ from a
 * fresh generation (used by CI to guarantee CSS tokens never drift).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..');
const stylesDir = join(repoRoot, 'packages', 'core', 'src', 'styles');

// The catalog imports no generated file, so this runs even when one is missing.
const { CSS_TOKENS, CSS_TOKEN_ROOT_SELECTORS } = await import(
  join(stylesDir, 'token-catalog.ts')
);
const { CURVE_NAMES, curveToCSSLinear } = await import(
  join(repoRoot, 'packages', 'core', 'src', 'motion', 'curves.ts')
);
const { THEME_ROLES } = await import(join(stylesDir, 'theme-role-catalog.ts'));

const GENERATED_HEADER = `/* GENERATED FILE — do not edit. Source: packages/core/src/styles/token-catalog.ts. Regenerate: bun run generate:tokens */`;

// Leave publisher properties free to inherit down the document. Each visualization
// starts its own private cascade. Motion is configured separately by the player.
const inputs = new Set(THEME_ROLES.filter(role => role.role !== 'motion').map(role => role.name));

function cssDefault(name, value) {
  if (!inputs.has(name)) return `${name}:${value.startsWith('\n') ? '' : ' '}${value};`;
  const fallback = value.trim().replace(/var\((--oc-[\w-]+)/g, (match, dependency) =>
    inputs.has(dependency) ? `var(--_oc-${dependency.slice(5)}` : match);
  const start = `--_oc-${name.slice(5)}: var(`;
  const line = `${start}${name}, ${fallback});`;
  if (line.length + 4 <= 100) return line;
  // Split only at outer commas, keeping rgba() and color-mix() intact.
  const parts = fallback.startsWith('color-mix(') ? [fallback] : fallback.split(/, (?![^()]*\))/);
  return `${start}\n      ${[name, ...parts].join(',\n      ')}\n    );`;
}

function generateTokensCss() {
  const selectorList = CSS_TOKEN_ROOT_SELECTORS.join(',\n');

  const tokenBlock = [];
  for (const token of CSS_TOKENS) {
    if (token.section) {
      tokenBlock.push('');
      // Multiline sections embed their own `\n   *` continuation — the generator
      // wraps them verbatim; changing the source string's whitespace will change output.
      if (token.section.includes('\n')) {
        tokenBlock.push(`  /*\n   * ${token.section}\n   */`);
      } else {
        tokenBlock.push(`  /* ${token.section} */`);
      }
    }
    const decl = `  ${cssDefault(token.name, token.light)}`;
    if (token.comment) {
      const inlined = `${decl} /* ${token.comment} */`;
      if (inlined.length > 100) {
        tokenBlock.push(`  /* ${token.comment} */`);
        tokenBlock.push(decl);
      } else {
        tokenBlock.push(inlined);
      }
    } else {
      tokenBlock.push(decl);
    }
  }

  const indentedTokenBlock = tokenBlock.map((line) => (line === '' ? '' : `  ${line}`)).join('\n');

  return `${GENERATED_HEADER}

@layer oc.tokens {
  /* ---------------------------------------------------------------------------
   * Custom properties (light mode defaults)
   *
   * Public inputs inherit from the publisher. Private values belong to each root.
   * --------------------------------------------------------------------------- */

  ${selectorList.replace(/\n/g, '\n  ')} {
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;

    /* Opt out of iOS text auto-inflation so measured widths match rendered text. */
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;

${indentedTokenBlock}
  }

  .oc-table-wrapper {
    --_oc-table-control-border: var(--oc-border, var(--_oc-text-muted));
  }
}
`;
}

function generateDarkCss() {
  const darkTokens = CSS_TOKENS.filter((t) => t.dark !== undefined);

  const lines = [];

  const surfaces = darkTokens.filter((t) =>
    ['--oc-bg', '--oc-card', '--oc-secondary'].includes(t.name),
  );
  const textLevels = darkTokens.filter((t) => t.name.startsWith('--oc-text'));
  const lineTokens = darkTokens.filter((t) =>
    ['--oc-gridline', '--oc-axis', '--oc-border'].includes(t.name),
  );
  const brandTokens = darkTokens.filter((t) =>
    ['--oc-accent', '--oc-accent-strong', '--oc-positive', '--oc-negative', '--oc-focus'].includes(
      t.name,
    ),
  );
  const interactiveTokens = darkTokens.filter((t) =>
    [
      '--oc-hover-bg',
      '--oc-tooltip-bg',
      '--oc-tooltip-border',
      '--oc-tooltip-shadow',
      '--oc-tooltip-text',
      '--oc-legend-text',
    ].includes(t.name),
  );

  function emitGroup(label, tokens) {
    lines.push(`    /* ${label} */`);
    for (const t of tokens) {
      lines.push(`    ${cssDefault(t.name, t.dark)}`);
    }
  }

  emitGroup('Surfaces (zinc-based achromatic ramp)', surfaces);
  lines.push('');
  lines.push('    /* Text levels — see tokens.css for the cross-mode naming rationale */');
  for (const t of textLevels) {
    lines.push(`    ${cssDefault(t.name, t.dark)}`);
  }
  lines.push('');
  emitGroup('Lines', lineTokens);
  lines.push('');
  lines.push('    /* Brand and semantic — accent stays cyan (no darkening on dark bg) */');
  for (const t of brandTokens) {
    lines.push(`    ${cssDefault(t.name, t.dark)}`);
  }
  lines.push('');
  lines.push('    /* Interactive states */');
  for (const t of interactiveTokens) {
    lines.push(`    ${cssDefault(t.name, t.dark)}`);
  }

  const emitted = new Set([...surfaces, ...textLevels, ...lineTokens, ...brandTokens, ...interactiveTokens].map((token) => token.name));
  const remaining = darkTokens.filter((token) => !emitted.has(token.name));
  if (remaining.length) {
    lines.push('');
    emitGroup('Annotation and neutral colors', remaining);
  }

  return `${GENERATED_HEADER}

@layer oc.tokens {
  /* ---------------------------------------------------------------------------
   * Dark mode overrides (fallback defaults)
   *
   * Explicit publisher inputs take precedence over these mode defaults.
   * --------------------------------------------------------------------------- */

  .oc-dark {
${lines.join('\n')}
  }
}
`;
}

/** A single-quoted TypeScript string literal. */
function quote(value) {
  const escaped = JSON.stringify(value).slice(1, -1).replaceAll('\\"', '"').replaceAll("'", "\\'");
  return `'${escaped}'`;
}

/** Indent of the tokens.css `linear()` layout, as the catalog passes it. */
const LINEAR_INDENT = '    ';

/**
 * A runtime expression for one catalog value. An `--oc-ease-<curve>` value
 * equal to that curve's `linear()` is rebuilt from the curve stops chart
 * bundles already carry, instead of baking a second copy in as text.
 */
function valueExpression(name, value) {
  const curve = name.replace(/^--oc-ease-/, '');
  const fromCurve =
    curve !== name &&
    CURVE_NAMES.includes(curve) &&
    curveToCSSLinear(curve, { indent: LINEAR_INDENT }) === value;
  return fromCurve ? `curveToCSSLinear(${quote(curve)}, LINEAR_LAYOUT)` : quote(value);
}

function generateRuntimeDefaults() {
  const entries = CSS_TOKENS.map(({ name, light, dark }) => {
    const values = dark === undefined ? [light] : [light, dark];
    return `    [${quote(name)}, [${values.map((value) => valueExpression(name, value)).join(', ')}]],`;
  });

  return `/* GENERATED FILE — do not edit. Source: packages/core/src/styles/token-catalog.ts. Regenerate: bun run generate:tokens */

import { curveToCSSLinear } from '../motion/curves';

type TokenDefaults = readonly [light: string, dark?: string];

/**
 * Stylesheet default of every public CSS token, in catalog order, without the
 * catalog's documentation. A token with one value uses it in both modes.
 */
// biome-ignore format: generated, one token per line
export const CSS_TOKEN_DEFAULTS: ReadonlyMap<string, TokenDefaults> = /* @__PURE__ */ (() => {
  const LINEAR_LAYOUT = { indent: ${quote(LINEAR_INDENT)} };
  return new Map<string, TokenDefaults>([
${entries.join('\n')}
  ]);
})();
`;
}

/** Source line shared by the files generated from the role registry. */
const ROLE_SOURCE = 'Source: packages/core/src/styles/theme-role-catalog.ts. Regenerate: bun run generate:tokens';

/** A TypeScript literal for a path segment or bound. */
function literal(value) {
  return typeof value === 'number' ? String(value) : quote(value);
}

function generateHostRoles() {
  // Share repeated role descriptors without widening the generated literal keys or paths.
  const factories = new Map();
  const rows = THEME_ROLES.filter((role) => role.role === 'shared').map(({ name, kind, path, bounds }) => {
    const fields = [`kind: ${quote(kind)}`, 'path'];
    if (bounds) fields.push(`min: ${bounds.min}`, `max: ${bounds.max}`);
    const descriptor = fields.join(', ');
    if (!factories.has(descriptor)) factories.set(descriptor, `${kind}Role${factories.size}`);
    return `    ${quote(name)}: ${factories.get(descriptor)}([${path.map(literal).join(', ')}]),`;
  });
  const helpers = [...factories].map(([descriptor, name]) =>
    `  const ${name} = <const P extends HostRole['path']>(path: P) => ({ ${descriptor} } as const);`,
  );
  return `/* GENERATED FILE — do not edit. ${ROLE_SOURCE} */

import type { HostRole } from './host-roles';

/**
 * Shared theme roles a host snapshot may supply, keyed by public CSS name in
 * registry order: canonical typed path, value kind and inclusive bounds.
 */
// biome-ignore format: generated, one role per line
export const HOST_ROLES = /* @__PURE__ */ (() => {
${helpers.join('\n')}
  return {
${rows.join('\n')}
  } as const satisfies Record<string, HostRole>;
})();
`;
}

/**
 * The default theme in both modes, for the role table's typed defaults. The
 * theme modules read token-defaults.generated.ts, so they load only once that
 * file is current.
 */
async function loadDefaultThemes() {
  const theme = join(repoRoot, 'packages', 'core', 'src', 'theme');
  const { resolveTheme } = await import(join(theme, 'resolve.ts'));
  const { adaptTheme } = await import(join(theme, 'dark-mode.ts'));
  return { light: resolveTheme(), dark: adaptTheme(resolveTheme()) };
}

/** `colors.categorical[0]`, or a note for the reference surface's empty path. */
function formatPath(path) {
  if (!path) return '';
  if (path.length === 0) return 'reference surface';
  return path.map((segment, index) => (typeof segment === 'number' ? `[${segment}]` : index ? `.${segment}` : segment)).join('');
}

function valueAt(theme, path) {
  return path?.reduce((node, segment) => node?.[segment], theme);
}

/** A table cell: code-formatted when asked, whitespace collapsed, pipes escaped. */
function cell(text, code = false) {
  if (text === undefined || text === '') return '';
  const flat = String(text).replace(/\s+/g, ' ').trim().replaceAll('|', '\\|');
  return code ? `\`${flat}\`` : flat;
}

function modes(light, dark) {
  if (light === undefined) return '';
  return light === dark || dark === undefined ? cell(light, true) : `${cell(light, true)} / ${cell(dark, true)}`;
}

function typedDefault(role, themes) {
  const path = role.resolved ?? role.path;
  if (!path) return '';
  const unit = role.kind === 'length' ? 'px' : '';
  const read = (theme) => {
    const value = valueAt(theme, path);
    return value === undefined ? undefined : `${value}${unit}`;
  };
  return modes(read(themes.light), read(themes.dark));
}

function sharedRow(role, css, themes) {
  const bounds = role.bounds ? ` ${role.bounds.exclusiveMin ? '>' : ''}${role.bounds.min}–${role.bounds.max}` : '';
  return [
    cell(role.name, true), cell(formatPath(role.path), true), `${role.kind}${bounds}`,
    modes(css?.light, css?.dark), typedDefault(role, themes), role.measurement,
    cell(role.clear), cell(role.derivation), role.consumers.map((file) => cell(file, true)).join('<br>'),
  ];
}

function otherRow(role, css, themes) {
  return [
    cell(role.name, true), modes(css?.light, css?.dark), cell(formatPath(role.resolved), true),
    typedDefault(role, themes), cell(role.derivation), role.consumers.map((file) => cell(file, true)).join('<br>'),
  ];
}

function table(headers, rows) {
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n');
}

const ROLE_SECTIONS = [
  ['derived', 'Derived roles', 'Computed from other roles. Hosts and authors set the sources instead.'],
  ['ui', 'Interface utilities (CSS only)', 'Interactive and decorative styling. Never measured, never in the typed theme or a host snapshot.'],
  ['motion', 'Motion', 'Entrance and hover timing. Outside the measured theme.'],
];

function generateRoleTable(themes) {
  const css = new Map(CSS_TOKENS.map((token) => [token.name, token]));
  const shared = THEME_ROLES.filter((role) => role.role === 'shared');
  const sections = ROLE_SECTIONS.map(([kind, title, intro]) => {
    const rows = THEME_ROLES.filter((role) => role.role === kind).map((role) => otherRow(role, css.get(role.name), themes));
    return `## ${title}\n\n${intro}\n\n${table(['CSS name', 'Stylesheet default (light / dark)', 'Resolved mirror', 'Mirror default (light / dark)', 'Derivation', 'Consumers'], rows)}`;
  });
  return `---
title: "Theme roles"
description: "Publisher inputs, typed theme paths, default values, limits and CSS utilities."
section: tokens
order: 3
---

# Theme roles

<!-- GENERATED FILE — do not edit. ${ROLE_SOURCE} -->

Each shared role maps a publisher CSS variable to a typed theme setting.
For server rendering, pass the concrete values for the selected mode as
\`hostTheme\`. The spec takes priority over these defaults. Use numbers in CSS
pixels for lengths. An input without a stylesheet default stays unset until
the publisher supplies it.

## Shared roles

${table(['CSS name', 'Typed path', 'Kind and bounds', 'Stylesheet default (light / dark)', 'Typed default (light / dark)', 'Affects', 'Clear', 'Derivation', 'Consumers'], shared.map((role) => sharedRow(role, css.get(role.name), themes)))}

${sections.join('\n\n')}
`;
}

/**
 * Write `content` to `outPath`, or with `check` compare them.
 *
 * @returns Whether the file on disk differed in check mode.
 */
function emit(outPath, content, check) {
  const filename = outPath.slice(repoRoot.length + 1);
  if (!check) {
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, content);
    console.log(`Wrote ${filename} (${content.length} bytes)`);
    return false;
  }
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
  if (current === content) return false;
  console.error(`CSS token drift: ${filename} is out of date. Run: bun run generate:tokens`);
  return true;
}

async function main() {
  const check = process.argv.includes('--check');
  // Generated from the catalogs alone.
  const catalogFiles = [
    [join(stylesDir, 'tokens.css'), generateTokensCss()],
    [join(stylesDir, 'dark.css'), generateDarkCss()],
    [join(stylesDir, 'token-defaults.generated.ts'), generateRuntimeDefaults()],
    [join(stylesDir, 'host-roles.generated.ts'), generateHostRoles()],
  ];
  let drifted = false;
  for (const [outPath, content] of catalogFiles) drifted = emit(outPath, content, check) || drifted;
  if (drifted) {
    console.error('docs/theme-roles.md is checked once the files above are current.');
    process.exitCode = 1;
    return;
  }
  const table = generateRoleTable(await loadDefaultThemes());
  if (emit(join(repoRoot, 'docs', 'theme-roles.md'), table, check)) process.exitCode = 1;
  else if (check) console.log('CSS tokens are up to date.');
}

await main();
