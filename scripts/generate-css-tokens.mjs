#!/usr/bin/env node
/**
 * Generate tokens.css, dark.css and the runtime token defaults from the
 * single source of truth in packages/core/src/styles/token-catalog.ts.
 * The runtime defaults (token-defaults.generated.ts) carry names and values
 * only, with easing values rebuilt from their curves, so lookups never bundle
 * the catalog's documentation.
 *
 * Run with bun (imports TS source directly, no build needed):
 *   bun scripts/generate-css-tokens.mjs
 *
 * Pass --check to fail (exit 1) if the committed files differ from a
 * fresh generation (used by CI to guarantee CSS tokens never drift).
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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

// The stylesheets still name token-definitions.ts, the public module that
// re-exports the catalog, so their bytes stay unchanged.
const GENERATED_HEADER = `/* GENERATED FILE — do not edit. Source: packages/core/src/styles/token-definitions.ts. Regenerate: bun run generate:tokens */`;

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
    const decl = token.light.startsWith('\n')
      ? `  ${token.name}:${token.light};`
      : `  ${token.name}: ${token.light};`;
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
   * Defaults remain in CSS so host styles can override them. The JS theme
   * engine stamps only authored theme overrides (theme-tokens.ts).
   * --------------------------------------------------------------------------- */

  ${selectorList.replace(/\n/g, '\n  ')} {
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;

    /* Opt out of iOS text auto-inflation so measured widths match rendered text. */
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;

${indentedTokenBlock}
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
      lines.push(`    ${t.name}: ${t.dark};`);
    }
  }

  emitGroup('Surfaces (zinc-based achromatic ramp)', surfaces);
  lines.push('');
  lines.push('    /* Text levels — see tokens.css for the cross-mode naming rationale */');
  for (const t of textLevels) {
    lines.push(`    ${t.name}: ${t.dark};`);
  }
  lines.push('');
  emitGroup('Lines', lineTokens);
  lines.push('');
  lines.push('    /* Brand and semantic — accent stays cyan (no darkening on dark bg) */');
  for (const t of brandTokens) {
    lines.push(`    ${t.name}: ${t.dark};`);
  }
  lines.push('');
  lines.push('    /* Interactive states */');
  for (const t of interactiveTokens) {
    lines.push(`    ${t.name}: ${t.dark};`);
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
   * Dark defaults stay in CSS; authored theme overrides are resolved and
   * stamped by the JS theme engine.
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

function main() {
  const check = process.argv.includes('--check');
  let drifted = false;

  const files = [
    ['tokens.css', generateTokensCss()],
    ['dark.css', generateDarkCss()],
    ['token-defaults.generated.ts', generateRuntimeDefaults()],
  ];

  for (const [filename, content] of files) {
    const outPath = join(stylesDir, filename);

    if (check) {
      const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : '';
      if (current !== content) {
        drifted = true;
        console.error(
          `CSS token drift: ${filename} is out of date. Run: bun run generate:tokens`,
        );
      }
    } else {
      writeFileSync(outPath, content);
      console.log(`Wrote ${filename} (${content.length} bytes)`);
    }
  }

  if (check && drifted) process.exit(1);
  if (check) console.log('CSS tokens are up to date.');
}

main();
