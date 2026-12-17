/**
 * Theme `<style>` block for self-contained SVG export.
 *
 * Charts render most fills as inline SVG attributes, but a handful of chrome
 * elements (metric cells, the eyebrow dot, legend text, endpoint labels)
 * take their fill from CSS classes in `chrome.css` via `--oc-*` variables. That
 * works on-screen because the live SVG inherits the page stylesheet — but a
 * serialized/rasterized export (PNG/JPG/GIF) is detached from the page, so those
 * class-based fills vanish. This module builds a `<style>` block that resolves
 * every such rule against a concrete `ResolvedTheme`, so injecting it into an
 * export clone makes the SVG fully self-contained.
 *
 * Both the headless renderer (`static.ts`) and the browser export path use this,
 * so class-based styling round-trips identically no matter which path produced
 * the SVG. Browser-safe (no Node imports) so the browser exporters can import it.
 */

import type { ResolvedTheme } from '@opendata-ai/openchart-core';
import { adaptForLightLineStroke, cssTokenDefault } from '@opendata-ai/openchart-core';
import {
  CSS_TOKEN_NAMES,
  checkThemeOverrides,
  chromeTracking,
  HOST_ROLES,
  type HostRole,
} from '@opendata-ai/openchart-core/internal';
import { PROPORTIONAL_CHROME_ROLES, SVG_NS } from './renderers/svg-dom';
import { unresolvedPaintError } from './static-paint';

/** A path into a resolved theme, such as `['chrome', 'title', 'fontSize']`. */
export type ThemeLeafPath = readonly (string | number)[];

/** One custom property the block declares, and the theme leaf it serializes. */
interface StyleRole {
  readonly name: string;
  readonly path: ThemeLeafPath;
  /** The authored leaf whose shared check and bounds apply, when it differs from `path`. */
  readonly check?: ThemeLeafPath;
  /** Formats a checked value. Roles without one write the value as is. */
  readonly format?: (value: unknown) => string;
  /** An absent value is valid and formats to the role's own default. */
  readonly optional?: boolean;
}

const px = (value: unknown) => `${value}px`;
const TEXT_CHECK = ['colors', 'text'];

/** Every role the block serializes, in declaration order. */
const STYLE_ROLES: readonly StyleRole[] = [
  { name: '--oc-font-family', path: ['fonts', 'family'] },
  { name: '--oc-font-mono', path: ['fonts', 'mono'] },
  { name: '--oc-title-size', path: ['chrome', 'title', 'fontSize'], format: px },
  { name: '--oc-title-weight', path: ['chrome', 'title', 'fontWeight'] },
  {
    name: '--oc-title-tracking',
    path: ['chrome', 'title', 'letterSpacing'],
    format: (value) => chromeTracking('title', value as number | undefined),
    optional: true,
  },
  { name: '--oc-subtitle-size', path: ['chrome', 'subtitle', 'fontSize'], format: px },
  { name: '--oc-subtitle-weight', path: ['chrome', 'subtitle', 'fontWeight'] },
  { name: '--oc-source-size', path: ['chrome', 'source', 'fontSize'], format: px },
  { name: '--oc-source-weight', path: ['chrome', 'source', 'fontWeight'] },
  { name: '--oc-body-size', path: ['fonts', 'sizes', 'body'], format: px },
  { name: '--oc-eyebrow-size', path: ['chrome', 'eyebrow', 'fontSize'], format: px },
  { name: '--oc-eyebrow-weight', path: ['chrome', 'eyebrow', 'fontWeight'] },
  {
    name: '--oc-eyebrow-tracking',
    path: ['chrome', 'eyebrow', 'letterSpacing'],
    format: (value) => chromeTracking('eyebrow', value as number | undefined),
    optional: true,
  },
  { name: '--oc-bg', path: ['colors', 'neutral', 'surface'], check: ['colors', 'background'] },
  { name: '--oc-text', path: ['colors', 'text'] },
  { name: '--oc-text-muted', path: ['colors', 'axis'] },
  { name: '--oc-text-secondary', path: ['colors', 'neutral', 'secondary'], check: TEXT_CHECK },
  { name: '--oc-text-faint', path: ['colors', 'neutral', 'faint'], check: TEXT_CHECK },
  { name: '--oc-border', path: ['colors', 'neutral', 'border'], check: TEXT_CHECK },
  { name: '--oc-gridline', path: ['colors', 'gridline'] },
  // Hairline, not the tick-label ink.
  { name: '--oc-axis', path: ['colors', 'hairline'] },
  { name: '--oc-border-radius', path: ['borderRadius'], format: px },
  {
    name: '--oc-accent',
    path: ['colors', 'categorical', 0],
    check: TEXT_CHECK,
    format: (value) => (value as string | undefined) ?? cssTokenDefault('--oc-accent', 'light'),
    optional: true,
  },
  { name: '--oc-positive', path: ['colors', 'positive'] },
  { name: '--oc-negative', path: ['colors', 'negative'] },
  {
    name: '--oc-space-2',
    path: ['spacing', 'chromeGap'],
    format: (value) => `${(value as number) * 2}px`,
  },
  { name: '--oc-space-4', path: ['spacing', 'padding'], format: px },
];

/** A theme leaf whose read threw, which no check can accept. */
const UNREADABLE = Symbol('unreadable');

/** Read a leaf without trusting the theme's shape: a missing branch reads as undefined. */
export function readThemeLeaf(theme: unknown, path: ThemeLeafPath): unknown {
  try {
    let value = theme;
    for (const key of path) {
      if (value === null || typeof value !== 'object') return undefined;
      value = (value as Record<PropertyKey, unknown>)[key];
    }
    return value;
  } catch {
    // A hostile getter or proxy: the leaf is unusable, and the caller reports its path.
    return UNREADABLE;
  }
}

/** Wrap `value` at `path` so the shared authored-theme check can judge one leaf alone. */
function nestLeaf(path: ThemeLeafPath, value: unknown): unknown {
  return path.reduceRight<unknown>((inner, key) => ({ [key]: inner }), value);
}

function leafAccepted(role: StyleRole, value: unknown): boolean {
  // Resolved leaves are scalar. A portable light/dark object is not a serialized color.
  if (value === UNREADABLE || typeof value === 'object') return false;
  if (value === undefined) return !!role.optional;
  return checkThemeOverrides(nestLeaf(role.check ?? role.path, value), '').issues.length === 0;
}

/**
 * Read each explicit leaf once. Never spread or re-read untrusted branches. An
 * absent leaf is neither accepted nor invalid: the caller keeps its own value.
 */
export function checkedStyleLeaves(theme: unknown) {
  const invalid: ThemeLeafPath[] = [];
  const accepted: { path: ThemeLeafPath; value: unknown }[] = [];
  for (const role of STYLE_ROLES) {
    const value = readThemeLeaf(theme, role.path);
    if (value === undefined) continue;
    if (leafAccepted(role, value)) accepted.push({ path: role.path, value });
    else invalid.push(role.path);
  }
  return { invalid, accepted };
}

/** The leaf a declared custom property serializes, such as `['colors', 'text']` for `--oc-text`. */
function styleRolePath(name: string): ThemeLeafPath | undefined {
  return STYLE_ROLES.find((role) => role.name === name)?.path;
}

/** True when the shared theme checks accept `value` for the declared leaf at `path`. */
function acceptsStyleLeaf(path: ThemeLeafPath, value: unknown): boolean {
  const pointer = leafPointer(path);
  const role = STYLE_ROLES.find((candidate) => leafPointer(candidate.path) === pointer);
  return !!role && leafAccepted(role, value);
}

/** Format a path as the JSON pointer a warning names. */
export function leafPointer(path: ThemeLeafPath): string {
  return `/${path.join('/')}`;
}

/** Copy `value` with the leaf at `path` replaced, leaving the input untouched. */
export function withLeaf(target: unknown, path: ThemeLeafPath, value: unknown): unknown {
  if (path.length === 0) return value;
  const [key, ...rest] = path;
  const base = (target !== null && typeof target === 'object' ? target : {}) as Record<
    PropertyKey,
    unknown
  >;
  const copy = (Array.isArray(base) ? [...base] : { ...base }) as Record<PropertyKey, unknown>;
  copy[key] = withLeaf(base[key], rest, value);
  return copy;
}

const REFERENCE = /var\(|\bcurrentcolor\b/i;
const REFERENCE_KINDS: ReadonlySet<HostRole['kind']> = new Set(['color', 'surface', 'family']);

/** Index of the `)` closing the `(` at `open`, or -1 when the parentheses don't balance. */
function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index++) {
    if (text[index] === '(') depth++;
    else if (text[index] === ')' && --depth === 0) return index;
  }
  return -1;
}

/** Split `var()` arguments at the first top-level comma into the name and an optional fallback. */
function splitArguments(inner: string): { name: string; fallback?: string } {
  let depth = 0;
  for (let index = 0; index < inner.length; index++) {
    if (inner[index] === '(') depth++;
    else if (inner[index] === ')') depth--;
    else if (inner[index] === ',' && depth === 0)
      return { name: inner.slice(0, index).trim(), fallback: inner.slice(index + 1).trim() };
  }
  return { name: inner.trim() };
}

/**
 * Replace each `var()` in `text` with `lookup`'s value, else its fallback, as
 * a standalone file would. Undefined when a reference has neither, for
 * `currentColor` (the page's text color), or for unbalanced parentheses.
 */
function substituteReferences(
  text: string,
  lookup: (name: string) => string | undefined,
): string | undefined {
  let output = '';
  let rest = text;
  for (let match = REFERENCE.exec(rest); match; match = REFERENCE.exec(rest)) {
    output += rest.slice(0, match.index);
    if (match[0].length > 4) return undefined;
    const open = match.index + 3;
    const close = closingParen(rest, open);
    if (close < 0) return undefined;
    const { name, fallback } = splitArguments(rest.slice(open + 1, close));
    const value =
      lookup(name) ?? (fallback === undefined ? undefined : substituteReferences(fallback, lookup));
    if (value === undefined) return undefined;
    output += value;
    rest = rest.slice(close + 1);
  }
  return output + rest;
}

/** The leaf a referenced custom property reads: a serialized role, or a registered color or family. */
function referencePath(name: string): ThemeLeafPath | undefined {
  const role = (HOST_ROLES as Record<string, HostRole>)[name];
  if (role && !REFERENCE_KINDS.has(role.kind)) return undefined;
  return styleRolePath(name) ?? role?.path;
}

/**
 * Make each accepted explicit leaf concrete. A role reference reads the
 * explicit leaf for that role, else `base`'s (the committed theme beneath it),
 * else the role's token default; a leaf naming its own role reads `base`.
 * Other variables take their fallback. What only a page could supply (a
 * variable with no fallback, `currentColor`, a cycle) is reported by its
 * pointer under the export options, such as `/theme/colors/text`.
 */
export function resolveStyleReferences(
  accepted: readonly { path: ThemeLeafPath; value: unknown }[],
  base: (path: ThemeLeafPath) => unknown,
  mode: 'light' | 'dark',
) {
  const authored = new Map(accepted.map(({ path, value }) => [leafPointer(path), value]));
  const visiting = new Set<string>();
  const within = (key: string, resolve: () => string | undefined) => {
    if (visiting.has(key)) return undefined;
    visiting.add(key);
    try {
      return resolve();
    } finally {
      visiting.delete(key);
    }
  };
  const resolveText = (
    text: string,
    at: ThemeLeafPath,
    explicitLayer: boolean,
  ): string | undefined =>
    substituteReferences(text, (name) => {
      const path = referencePath(name);
      if (!path) return undefined;
      const pointer = leafPointer(path);
      const explicitRole = explicitLayer && pointer !== leafPointer(at);
      const own = explicitRole ? authored.get(pointer) : undefined;
      if (typeof own === 'string')
        return within(`explicit${pointer}`, () => resolveText(own, path, true));
      const value = base(path);
      if (typeof value === 'string')
        return within(`base${pointer}`, () => resolveText(value, path, false));
      return CSS_TOKEN_NAMES.includes(name) ? cssTokenDefault(name, mode) : undefined;
    });

  const leaves: { path: ThemeLeafPath; value: unknown }[] = [];
  const unresolved: { path: string; expression: string }[] = [];
  const refused: ThemeLeafPath[] = [];
  for (const { path, value } of accepted) {
    if (typeof value !== 'string' || !REFERENCE.test(value)) {
      leaves.push({ path, value });
      continue;
    }
    const pointer = leafPointer(path);
    const resolved = within(`explicit${pointer}`, () => resolveText(value, path, true));
    if (resolved === undefined) unresolved.push({ path: `/theme${pointer}`, expression: value });
    else if (acceptsStyleLeaf(path, resolved)) leaves.push({ path, value: resolved });
    else refused.push(path);
  }
  return { leaves, unresolved, refused };
}

/**
 * A directly exported theme with its references made concrete, since the
 * detached file has no page CSS. A reference to a role the theme leaves out
 * reads the role's token default. Returns the theme itself when nothing refers
 * to the page; a resolved value the shared checks refuse is cleared, so the
 * style block falls back to its default with a warning.
 *
 * @throws {ExportRequestError} `UNRESOLVED_PAINT` naming each leaf only a page could resolve.
 */
export function concreteExportTheme(theme: ResolvedTheme): ResolvedTheme {
  const { accepted } = checkedStyleLeaves(theme);
  if (!accepted.some(({ value }) => typeof value === 'string' && REFERENCE.test(value)))
    return theme;
  const mode = readThemeLeaf(theme, ['isDark']) === true ? 'dark' : 'light';
  const { leaves, unresolved, refused } = resolveStyleReferences(accepted, () => undefined, mode);
  if (unresolved.length) throw unresolvedPaintError('Export', unresolved);
  let concrete: unknown = theme;
  for (const { path, value } of leaves) concrete = withLeaf(concrete, path, value);
  for (const path of refused) concrete = withLeaf(concrete, path, undefined);
  return concrete as ResolvedTheme;
}

/**
 * Declarations for each role. A leaf the shared theme checks refuse never
 * reaches the CSS text: its token default for the theme's mode takes its place.
 */
function styleDeclarations(theme: ResolvedTheme): { props: string[]; invalid: ThemeLeafPath[] } {
  const mode = readThemeLeaf(theme, ['isDark']) === true ? 'dark' : 'light';
  const props: string[] = [];
  const invalid: ThemeLeafPath[] = [];
  for (const role of STYLE_ROLES) {
    const value = readThemeLeaf(theme, role.path);
    let declared: string;
    if (leafAccepted(role, value)) declared = role.format ? role.format(value) : `${value}`;
    else {
      invalid.push(role.path);
      declared = cssTokenDefault(role.name, mode);
    }
    props.push(`${role.name}: ${declared}`);
    if (role.name === '--oc-accent')
      props.push(`--oc-accent-strong: ${adaptForLightLineStroke(declared)}`);
    if (role.name === '--oc-negative')
      props.push(`--oc-legend-text: ${cssTokenDefault('--oc-legend-text', mode)}`);
  }
  return { props, invalid };
}

/** Escape a root id for an id selector, keeping the established `\.` form for dots. */
function selectorId(id: string): string {
  return id.replace(/[^\w\u0080-\uFFFF-]/g, (char) =>
    /[!-~]/.test(char) ? `\\${char}` : `\\${char.codePointAt(0)!.toString(16)} `,
  );
}

/**
 * Build the theme `<style>` block CSS text for a resolved theme. Sets the
 * `--oc-*` custom properties on each supported SVG root and defines every class-based
 * chrome rule against them. Leaves the shared theme checks refuse fall back to
 * the token default with one console warning naming their paths.
 *
 * `proportionalRoot` marks a block for a root that already draws proportional
 * figures (a race frame), where the per-role proportional rule is redundant and,
 * scoped per role, costs about 650 bytes in every frame.
 */
export function buildThemeStyleBlock(
  theme: ResolvedTheme,
  rootId?: string,
  { proportionalRoot = false }: { proportionalRoot?: boolean } = {},
): string {
  const { props, invalid } = styleDeclarations(theme);
  if (invalid.length)
    console.warn(
      `[openchart] Export theme leaves were invalid and use the default theme instead: ${invalid.map(leafPointer).join(', ')}.`,
    );

  const rules = [
    // Tabular figures keep ticks, values and legend entries aligned.
    `svg.oc-chart, svg.oc-map, svg.oc-tilemap, svg.oc-barlist, svg.oc-race { ${props.join('; ')}; font-variant-numeric: tabular-nums; }`,
    `svg.oc-race { font-variant-numeric: normal; direction: ltr; }`,
    ...(proportionalRoot
      ? []
      : [
          `${PROPORTIONAL_CHROME_ROLES.map((role) => `.${role}`).join(', ')} { font-variant-numeric: normal; }`,
        ]),
    `.oc-chrome { font-family: var(--oc-font-family); }`,
    `.oc-eyebrow { font-size: var(--oc-eyebrow-size); font-weight: var(--oc-eyebrow-weight); letter-spacing: var(--oc-eyebrow-tracking); text-transform: uppercase; fill: var(--oc-accent); }`,
    `.oc-title { font-size: var(--oc-title-size); font-weight: var(--oc-title-weight); letter-spacing: var(--oc-title-tracking); fill: var(--oc-text); }`,
    `.oc-subtitle { font-size: var(--oc-subtitle-size); font-weight: var(--oc-subtitle-weight); fill: var(--oc-text-muted); }`,
    `.oc-source, .oc-byline, .oc-footer { font-size: var(--oc-source-size); font-weight: var(--oc-source-weight); fill: var(--oc-text-muted); }`,
    `.oc-brand { font-size: 11px; font-weight: 500; letter-spacing: 0.02em; fill: var(--oc-text-faint); }`,
    `.oc-eyebrow-dot { fill: var(--oc-accent); }`,
    `.oc-metrics { font-family: var(--oc-font-family); }`,
    `.oc-metric-label { font-size: 11px; font-weight: 500; letter-spacing: 0.06em; text-transform: uppercase; fill: var(--oc-text-muted); }`,
    `.oc-metric-value { font-size: 22px; font-weight: 600; letter-spacing: -0.02em; fill: var(--oc-text); font-variant-numeric: tabular-nums; }`,
    `.oc-metric-delta-up { fill: var(--oc-positive); font-size: 12px; font-weight: 500; }`,
    `.oc-metric-delta-down { fill: var(--oc-negative); font-size: 12px; font-weight: 500; }`,
    `.oc-axis-tick-inline { font-size: 11px; font-weight: 400; fill: var(--oc-text-muted); }`,
    `.oc-endpoint-labels { font-family: var(--oc-font-family); }`,
    `.oc-endpoint-label { fill: var(--oc-endpoint-label-color, var(--oc-text)); }`,
    `.oc-endpoint-value { fill: var(--oc-endpoint-value-color, var(--oc-text-muted)); }`,
    `.oc-endpoint-leader { stroke: var(--oc-endpoint-leader-color, currentColor); }`,
    `.oc-annotation-subtitle { fill: var(--oc-annotation-subtitle-color, var(--oc-text-muted)); }`,
    `.oc-metric-secondary { fill: var(--oc-text-muted); font-size: 12px; font-weight: 400; }`,
    `.oc-legend { font-family: var(--oc-font-family); font-size: var(--oc-body-size); }`,
    `.oc-legend-entry { cursor: default; }`,
    `.oc-legend text { fill: var(--oc-legend-text); }`,
  ];

  const css = rules.join('\n');
  if (!rootId) return css;
  const id = selectorId(rootId);
  return css.replace(
    /([^{}]+)\{/g,
    (_match, selectors: string) =>
      `${selectors
        .split(',')
        .map((selector) => {
          const value = selector.trim();
          return value.startsWith('svg.') ? `${value}#${id}` : `#${id} ${value}`;
        })
        .join(', ')} {`,
  );
}

/**
 * Inject the theme style block into an SVG clone's `<defs>` so class-based fills
 * survive serialization. Replaces any prior export theme block, so repeated
 * preparation produces one block. No-op if `theme` is
 * undefined (nothing to resolve against).
 */
export function injectThemeStyleBlock(svg: SVGElement, theme: ResolvedTheme | undefined): void {
  if (!theme) return;
  for (const previous of svg.querySelectorAll('style[data-oc-theme]')) previous.remove();
  const race = svg.classList.contains('oc-race');
  // The race recreates its mark host and the clip defs it owns between passes.
  let defs = svg.querySelector(race ? ':scope > defs' : 'defs');
  if (!defs) {
    defs = document.createElementNS(SVG_NS, 'defs');
    svg.insertBefore(defs, svg.firstChild);
  }
  const style = document.createElementNS(SVG_NS, 'style');
  style.setAttribute('data-oc-theme', '');
  style.textContent = buildThemeStyleBlock(theme);
  defs.insertBefore(style, defs.firstChild);
}

/**
 * Timing tokens an entrance stamps inline on the root it renders
 * (`stampAnimationVars`). They are that render's motion state, not theme: an
 * export never copies them from the live cascade (a settled export carries
 * none) and never strips the ones its own clone stamped (the GIF's frame
 * sampler reads them).
 */
const ENTRANCE_TIMING_TOKENS = new Set([
  '--oc-animation-duration',
  '--oc-animation-stagger',
  '--oc-annotation-delay',
]);

/** Preserve the live host CSS tokens when an export leaves its document. */
export function copyComputedThemeProperties(source: SVGElement, clone: SVGElement): void {
  if (!source.isConnected) return;
  const computed = getComputedStyle(source);
  for (const name of CSS_TOKEN_NAMES) {
    if (ENTRANCE_TIMING_TOKENS.has(name)) continue;
    const value = computed.getPropertyValue(name).trim();
    if (value) clone.style.setProperty(name, value);
  }
}

/**
 * Prepare a detached copy for export. With a theme, the copy carries that
 * theme alone and never reads the live cascade, which may hold a publisher
 * change no render has committed. An explicit theme also clears inline public
 * tokens, which would otherwise beat its stylesheet. Without a theme (a direct
 * export of an element no mount owns), an attached source keeps its cascade.
 */
export function prepareSettledExportTheme(
  source: SVGElement,
  settled: SVGElement,
  theme: ResolvedTheme | undefined,
  explicitTheme = false,
): void {
  if (!theme) {
    copyComputedThemeProperties(source, settled);
    return;
  }
  if (explicitTheme) {
    for (const name of CSS_TOKEN_NAMES) {
      if (!ENTRANCE_TIMING_TOKENS.has(name)) settled.style.removeProperty(name);
    }
  }
  injectThemeStyleBlock(settled, theme);
}
