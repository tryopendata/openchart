#!/usr/bin/env node
/**
 * Generate keyframes.css, animation.css and table-animation.css from the
 * choreography table in packages/core/src/motion/choreography.ts, and the
 * per-keyframe settle shares in motion/settle-fractions.generated.ts from the
 * stops in motion/keyframes.ts.
 *
 * Run with bun (imports TS source directly, no build needed):
 *   bun scripts/generate-motion-css.mjs
 *
 * Pass --check to fail (exit 1) if the committed files differ from a
 * fresh generation (used by CI to guarantee the motion output never drifts).
 *
 * choreography.ts imports the settle table, so the table is generated from
 * keyframes.ts alone and written before choreography.ts is loaded. That keeps
 * a deleted or stale table regenerable.
 *
 * Output is passed through `biome format` so `bun run lint` accepts it as-is.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(__dirname, '..');
const stylesDir = join(repoRoot, 'packages', 'core', 'src', 'styles');
const motionDir = join(repoRoot, 'packages', 'core', 'src', 'motion');
const SETTLE_FILE = 'settle-fractions.generated.ts';

const { KEYFRAMES, keyframeSettleFractions, keyframeValueToCSS } = await import(
  join(motionDir, 'keyframes.ts')
);
// choreography.ts imports the settle table, so syncMotionCss loads these only
// once the table is on disk.
let anchorMs;
let ENTRANCE_ROLES;
let FADE_CURVE;

const GENERATED_HEADER = `/* GENERATED FILE — do not edit. Source: packages/core/src/motion/choreography.ts. Regenerate: bun run generate:motion */`;

const D = 'var(--oc-animation-duration)';
const PLAY_STATE = 'animation-play-state: var(--oc-play-state, running);';

/** A block comment; continuation lines align under the first word. */
function comment(text, indent) {
  const lines = text.split('\n');
  return `${indent}/* ${lines.join(`\n${indent}   `)} */`;
}

/** Trim float noise so fractions print as authored (0.35, not 0.35000000000000003). */
function fraction(value) {
  return Number(value.toFixed(6));
}

function timingCSS(timing) {
  switch (timing.kind) {
    case 'author':
      return 'var(--oc-animation-ease, var(--oc-ease-smooth))';
    case 'curve':
      return `var(--oc-ease-${timing.curve})`;
    case 'css':
      return timing.css;
    default:
      throw new Error(`Unknown timing kind ${timing.kind}`);
  }
}

function durationFallback(rule) {
  switch (rule.kind) {
    case 'base':
      return rule.factor === 1 ? D : `calc(${D} * ${rule.factor})`;
    case 'fixed':
      return `${rule.ms}ms`;
    default:
      throw new Error(`Unknown duration kind ${rule.kind}`);
  }
}

const STAGGER_CSS = {
  none: null,
  mark: 'var(--oc-animation-stagger) * var(--oc-mark-index, 0)',
  row: 'var(--oc-animation-stagger) * var(--oc-row-index, 0)',
  'map-line': 'var(--oc-mark-index, 0) * var(--oc-line-stagger, 40ms)',
  'map-point': 'var(--oc-mark-index, 0) * var(--oc-point-stagger, 60ms)',
  'map-sweep': 'var(--oc-map-delay, 0ms)',
  'tilemap-tile': 'var(--oc-tile-delay, 0ms)',
};

/**
 * The anchor offset the CSS falls back to when the renderer stamped none: the
 * default (smooth) resolution, either a share of D or a constant.
 */
function anchorFallback(role) {
  const a = anchorMs(role.name, { duration: 1000 });
  const b = anchorMs(role.name, { duration: 2000 });
  if (Math.abs(b - 2 * a) < 1e-6) {
    const f = fraction(a / 1000);
    return f === 1 ? D : `${D} * ${f}`;
  }
  if (Math.abs(b - a) < 1e-6) return `${fraction(a)}ms`;
  throw new Error(`Anchor of ${role.name} is neither proportional to D nor constant`);
}

function delayFallback(role) {
  const rule = role.delay;
  const parts = [];
  if (rule.after) {
    const fallback = anchorFallback(role);
    parts.push(`var(${role.vars.after}, ${fallback.includes('*') ? `calc(${fallback})` : fallback})`);
  }
  if (rule.plusAnnotationDelay) parts.push('var(--oc-annotation-delay, 150ms)');
  if (!(rule.stagger in STAGGER_CSS)) throw new Error(`Unknown stagger rule ${rule.stagger}`);
  const stagger = STAGGER_CSS[rule.stagger];
  if (stagger) parts.push(stagger);
  if (parts.length === 0) return '0ms';
  if (parts.length === 1 && /^var\([^*+]*\)$/.test(parts[0])) return parts[0];
  return `calc(${parts.join(' + ')})`;
}

function roleDeclarations(role) {
  const wholeDuration = `var(${role.vars.duration}, ${durationFallback(role.duration)})`;
  const line = role.name === 'map-line';
  const duration = line
    ? `calc(${wholeDuration} * var(--oc-map-line-part-fraction, 1))`
    : wholeDuration;
  const roleDelay = `var(${role.vars.delay}, ${delayFallback(role)})`;
  const delay = line
    ? `calc(${roleDelay} + ${wholeDuration} * var(--oc-map-line-part-start, 0))`
    : roleDelay;
  const timing = timingCSS(role.timing);
  if (role.fade && role.emit !== 'shorthand') {
    throw new Error(`Role ${role.name} has a fade track but does not emit the shorthand`);
  }
  if (role.emit === 'shorthand') {
    // The fade track shares the delay and play state (single values repeat
    // across the animation list).
    const fade = role.fade
      ? `, oc-enter-fade-only ${role.fade.ms}ms var(--oc-ease-${FADE_CURVE}) both`
      : '';
    return [
      `animation: ${role.keyframe} ${duration} ${timing} both${fade};`,
      `animation-delay: ${delay};`,
      PLAY_STATE,
      ...(line ? ['stroke-dasharray: 1;'] : []),
    ];
  }
  const decls = [];
  for (const part of role.emit) {
    if (part === 'name') decls.push(`animation-name: ${role.keyframe};`);
    else if (part === 'duration') decls.push(`animation-duration: ${duration};`);
    else if (part === 'timing') decls.push(`animation-timing-function: ${timing};`);
    else if (part === 'delay') decls.push(`animation-delay: ${delay};`);
    else throw new Error(`Unknown emit part ${part}`);
  }
  decls.push(PLAY_STATE);
  return decls;
}

function rule(selectors, decls, indent) {
  const inner = `${indent}  `;
  return `${selectors.join(',\n' + indent)} {\n${decls.map((d) => inner + d).join('\n')}\n${indent}}`;
}

/** Nested rules under one scope root (`& selector`). */
function nestedRoleRules(roles, indent) {
  const blocks = [];
  for (const role of roles) {
    const parts = [];
    if (role.comment) parts.push(comment(role.comment, indent));
    parts.push(
      rule(
        role.selectors.map((s) => `& ${s}`),
        roleDeclarations(role),
        indent,
      ),
    );
    for (const sel of role.suppress ?? []) {
      parts.push(rule([`& ${sel}`], ['animation: none;'], indent));
    }
    blocks.push(parts.join('\n'));
  }
  return blocks.join('\n\n');
}

function sectionComment(title, indent) {
  return `${indent}/* ---------------------------------------------------------------------------\n${indent} * ${title}\n${indent} * --------------------------------------------------------------------------- */`;
}

function generateAnimationCss() {
  const chart = ENTRANCE_ROLES.filter((r) => r.scope === 'chart');
  return `${GENERATED_HEADER}

@layer oc.animation {
${sectionComment('Animation scoped rules (.oc-animate enables animation on the chart root)', '  ')}

  .oc-animate {
${nestedRoleRules(chart, '    ')}
  }
}
`;
}

function generateTableAnimationCss() {
  const table = ENTRANCE_ROLES.filter((r) => r.scope === 'table');
  return `${GENERATED_HEADER}

@layer oc.animation {
${sectionComment('Table entrance animations (.oc-table-wrapper.oc-animate)', '  ')}

  .oc-table-wrapper.oc-animate {
${nestedRoleRules(table, '    ')}
  }
}
`;
}

function offsetLabel(offset) {
  if (offset === 0) return 'from';
  if (offset === 1) return 'to';
  return `${fraction(offset * 100)}%`;
}

function generateKeyframesCss() {
  const blocks = Object.entries(KEYFRAMES).map(([name, def]) => {
    const stops = def.stops
      .map((stop) => {
        const decls = Object.entries(stop.values).map(
          ([prop, value]) => `      ${prop}: ${keyframeValueToCSS(value)};`,
        );
        return `    ${offsetLabel(stop.offset)} {\n${decls.join('\n')}\n    }`;
      })
      .join('\n');
    return `${comment(def.comment, '  ')}\n  @keyframes ${name} {\n${stops}\n  }`;
  });
  return `${GENERATED_HEADER}

@layer oc.animation {
${sectionComment('Animation keyframes', '  ')}

${blocks.join('\n\n')}
}
`;
}

const SETTLE_HEADER = `/* GENERATED FILE, do not edit. Source: the stops in packages/core/src/motion/keyframes.ts. Regenerate: bun run generate:motion */`;

/** The settle table entrance timing reads, one `[geometry, opacity]` row per keyframe. */
function generateSettleFractionsTs() {
  const rows = Object.keys(KEYFRAMES).map((name) => {
    const { geometryFraction, opacityFraction } = keyframeSettleFractions(name);
    return `  '${name}': [${geometryFraction}, ${opacityFraction}],`;
  });
  return `${SETTLE_HEADER}

import type { KeyframeName } from './keyframes';

/**
 * When each keyframe stops changing, as shares of its duration: its non-opacity
 * properties at geometryFraction and its own opacity at opacityFraction (0 when
 * none animate). Entrance timing reads this so it never loads the frames.
 */
export const KEYFRAME_SETTLE: Readonly<
  Record<KeyframeName, readonly [geometryFraction: number, opacityFraction: number]>
> = {
${rows.join('\n')}
};
`;
}

function biomeFormat(content, outPath) {
  const bin = join(repoRoot, 'node_modules', '.bin', 'biome');
  return execFileSync(bin, ['format', `--stdin-file-path=${relative(repoRoot, outPath)}`], {
    cwd: repoRoot,
    input: content,
    encoding: 'utf8',
  });
}

/**
 * Writes one generated file, or with --check compares it with the committed copy.
 * @returns Whether the committed copy is missing or out of date (always false when writing).
 */
function syncGenerated(outPath, raw, check) {
  const filename = relative(repoRoot, outPath);
  const content = biomeFormat(raw, outPath);
  if (!check) {
    writeFileSync(outPath, content);
    console.log(`Wrote ${filename} (${content.length} bytes)`);
    return false;
  }
  const current = existsSync(outPath) ? readFileSync(outPath, 'utf8') : null;
  if (current === content) return false;
  const state = current === null ? 'missing' : 'out of date';
  console.error(`Motion drift: ${filename} is ${state}. Run: bun run generate:motion`);
  return true;
}

/**
 * Loads choreography.ts, which needs the settle table on disk, then writes or
 * checks the three stylesheets.
 * @returns Whether any committed stylesheet is missing or out of date.
 */
async function syncMotionCss(check) {
  ({ anchorMs, ENTRANCE_ROLES, FADE_CURVE } = await import(join(motionDir, 'choreography.ts')));
  const cssFiles = [
    ['keyframes.css', generateKeyframesCss()],
    ['animation.css', generateAnimationCss()],
    ['table-animation.css', generateTableAnimationCss()],
  ];
  let drifted = false;
  for (const [filename, raw] of cssFiles) {
    drifted = syncGenerated(join(stylesDir, filename), raw, check) || drifted;
  }
  return drifted;
}

const check = process.argv.includes('--check');
const settlePath = join(motionDir, SETTLE_FILE);
const settleDrifted = syncGenerated(settlePath, generateSettleFractionsTs(), check);

if (existsSync(settlePath)) {
  const cssDrifted = await syncMotionCss(check);
  if (check && (settleDrifted || cssDrifted)) process.exitCode = 1;
  else if (check) console.log('Motion CSS and settle fractions are up to date.');
} else {
  console.error(`Skipped the motion CSS check: choreography.ts cannot load without ${SETTLE_FILE}.`);
  process.exitCode = 1;
}
