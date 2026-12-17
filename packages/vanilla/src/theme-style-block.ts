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
import { CSS_TOKEN_NAMES, chromeTracking } from '@opendata-ai/openchart-core/internal';
import { PROPORTIONAL_CHROME_ROLES, SVG_NS } from './renderers/svg-dom';

/**
 * Build the theme `<style>` block CSS text for a resolved theme. Sets the
 * `--oc-*` custom properties on each supported SVG root and defines every class-based
 * chrome rule against them.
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
  const accent = theme.colors.categorical[0] ?? cssTokenDefault('--oc-accent', 'light');
  const bg = theme.colors.neutral.surface;

  const props = [
    `--oc-font-family: ${theme.fonts.family}`,
    `--oc-font-mono: ${theme.fonts.mono}`,
    `--oc-title-size: ${theme.chrome.title.fontSize}px`,
    `--oc-title-weight: ${theme.chrome.title.fontWeight}`,
    `--oc-title-tracking: ${chromeTracking('title', theme.chrome.title.letterSpacing)}`,
    `--oc-subtitle-size: ${theme.chrome.subtitle.fontSize}px`,
    `--oc-subtitle-weight: ${theme.chrome.subtitle.fontWeight}`,
    `--oc-source-size: ${theme.chrome.source.fontSize}px`,
    `--oc-source-weight: ${theme.chrome.source.fontWeight}`,
    `--oc-body-size: ${theme.fonts.sizes.body}px`,
    `--oc-eyebrow-size: ${theme.chrome.eyebrow.fontSize}px`,
    `--oc-eyebrow-weight: ${theme.chrome.eyebrow.fontWeight}`,
    `--oc-eyebrow-tracking: ${chromeTracking('eyebrow', theme.chrome.eyebrow.letterSpacing)}`,
    `--oc-bg: ${bg}`,
    `--oc-text: ${theme.colors.text}`,
    `--oc-text-muted: ${theme.colors.axis}`,
    `--oc-text-secondary: ${theme.colors.neutral.secondary}`,
    `--oc-text-faint: ${theme.colors.neutral.faint}`,
    `--oc-border: ${theme.colors.neutral.border}`,
    `--oc-gridline: ${theme.colors.gridline}`,
    // Hairline, not the tick-label ink.
    `--oc-axis: ${theme.colors.hairline}`,
    `--oc-border-radius: ${theme.borderRadius}px`,
    `--oc-accent: ${accent}`,
    `--oc-accent-strong: ${adaptForLightLineStroke(accent)}`,
    `--oc-positive: ${theme.colors.positive}`,
    `--oc-negative: ${theme.colors.negative}`,
    `--oc-legend-text: ${theme.isDark ? cssTokenDefault('--oc-legend-text', 'dark') : cssTokenDefault('--oc-legend-text', 'light')}`,
    `--oc-space-2: ${theme.spacing.chromeGap * 2}px`,
    `--oc-space-4: ${theme.spacing.padding}px`,
  ];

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
  const selectorId = rootId.replaceAll('.', '\\.');
  return css.replace(
    /([^{}]+)\{/g,
    (_match, selectors: string) =>
      `${selectors
        .split(',')
        .map((selector) => {
          const value = selector.trim();
          return value.startsWith('svg.') ? `${value}#${selectorId}` : `#${selectorId} ${value}`;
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

/** Prepare detached settled geometry with its live cascade or an export override. */
export function prepareSettledExportTheme(
  source: SVGElement,
  settled: SVGElement,
  theme: ResolvedTheme | undefined,
  explicitTheme = false,
): void {
  if (explicitTheme) {
    // A re-render may stamp authored mount values inline. They would beat the
    // export theme's stylesheet even when copying the live cascade is skipped.
    for (const name of CSS_TOKEN_NAMES) {
      if (!ENTRANCE_TIMING_TOKENS.has(name)) settled.style.removeProperty(name);
    }
  } else {
    copyComputedThemeProperties(source, settled);
  }
  injectThemeStyleBlock(settled, theme);
}
