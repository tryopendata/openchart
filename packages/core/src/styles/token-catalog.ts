/**
 * Source of truth for the public CSS tokens: values plus the sections,
 * comments and consumer notes that document them. `bun run generate:tokens`
 * derives tokens.css, dark.css and the documentation-free runtime defaults
 * (token-defaults.generated.ts) from this array. This module never imports
 * generated output, so the generator runs even when that file is absent.
 */

import { curveToCSSLinear } from '../motion/curves';

export interface CssTokenDef {
  name: string;
  light: string;
  dark?: string;
  comment?: string;
  consumers?: string;
  section?: string;
}

export const CSS_TOKEN_ROOT_SELECTORS: readonly string[] = [
  '.oc-root',
  '.oc-chart-root',
  '.oc-table-wrapper',
  '.oc-table-root',
  '.oc-graph-wrapper',
  '.oc-graph-root',
  '.oc-sankey-root',
  '.oc-tilemap-root',
  '.oc-barlist-root',
  '.oc-map-root',
];

/**
 * Text levels. Names invert across modes: in light mode "muted" sits at
 * a lighter zinc step than "subtle" because both are picked relative to
 * the active background, not from a fixed lightness ladder. The intent
 * is "muted = first step away from primary text"; "subtle = next step
 * down"; etc.
 *
 *   Light mode: text=zinc-950, secondary=zinc-700, muted=zinc-500,
 *               subtle=zinc-400, faint=zinc-300
 *   Dark mode (dark.css): inverts the surface tokens but keeps the same
 *               muted -> subtle -> faint progression away from primary.
 */

export const CSS_TOKENS: readonly CssTokenDef[] = /* @__PURE__ */ (() => [
  {
    name: '--oc-font-family',
    light:
      '\n      "Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },
  {
    name: '--oc-font-mono',
    light: '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
  },

  {
    section: 'Animation easing presets via CSS linear()',
    name: '--oc-ease-smooth',
    light: curveToCSSLinear('smooth', { indent: '    ' }),
  },
  {
    name: '--oc-ease-snappy',
    light: curveToCSSLinear('snappy', { indent: '    ' }),
    consumers: 'EASE_VAR_MAP in vanilla renderers',
  },
  {
    name: '--oc-ease-gentle',
    light: curveToCSSLinear('gentle', { indent: '    ' }),
    consumers: 'EASE_VAR_MAP in vanilla renderers',
  },
  {
    name: '--oc-ease-snap',
    light: curveToCSSLinear('snap', { indent: '    ' }),
    consumers: 'FADE_CURVE and curve-timed roles in the generated animation CSS',
  },
  {
    name: '--oc-ease-punch',
    light: curveToCSSLinear('punch', { indent: '    ' }),
    consumers: 'Curve-timed accent roles in the generated animation CSS',
  },
  {
    name: '--oc-ease-glide',
    light: curveToCSSLinear('glide', { indent: '    ' }),
    consumers: 'Curve-timed roles in the generated animation CSS',
  },

  { section: 'Animation timing defaults', name: '--oc-animation-duration', light: '800ms' },
  { name: '--oc-animation-stagger', light: '80ms' },
  { name: '--oc-annotation-delay', light: '150ms' },

  { section: 'Typography scale (editorial design system)', name: '--oc-title-size', light: '26px' },
  {
    name: '--oc-title-weight',
    light: '700',
    comment: 'one ladder: 400 regular / 500 medium / 600 semibold / 700 bold',
  },
  { name: '--oc-title-tracking', light: '-0.022em' },
  { name: '--oc-subtitle-size', light: '15px' },
  { name: '--oc-subtitle-weight', light: '400' },
  { name: '--oc-source-size', light: '12px' },
  { name: '--oc-source-weight', light: '400' },
  { name: '--oc-body-size', light: '13px' },
  {
    name: '--oc-gridline-zero',
    light: 'rgba(0, 0, 0, 0.22)',
    dark: 'rgba(255, 255, 255, 0.24)',
    comment: 'Emphasis for existing zero rules; does not change the domain',
  },
  {
    name: '--oc-endpoint-label-size',
    light: '13px',
    consumers: 'Endpoint geometry and authored theme stamp',
  },
  {
    name: '--oc-endpoint-value-size',
    light: '12px',
    consumers: 'Endpoint geometry and authored theme stamp',
  },
  { name: '--oc-endpoint-entry-gap', light: '6px', consumers: 'Endpoint collision spacing' },
  { name: '--oc-endpoint-value-gap', light: '4px', consumers: 'Endpoint internal spacing' },
  {
    name: '--oc-endpoint-column-gap',
    light: '18px',
    consumers: 'Endpoint frame reservation and placement',
  },
  {
    name: '--oc-map-no-data-fill',
    light: '#f0f0f0',
    dark: '#171719',
    comment: 'Engine omission derives neutral[100] from the active theme',
  },
  {
    name: '--oc-map-no-data-hatch',
    light: '#c9c9c9',
    dark: '#3d3e3f',
    comment: 'Engine omission derives neutral[300] from the active theme',
  },
  {
    name: '--oc-map-interior-border',
    light: 'rgba(0, 0, 0, 0.14)',
    dark: 'rgba(255, 255, 255, 0.18)',
  },
  {
    name: '--oc-map-outline-border',
    light: 'rgba(0, 0, 0, 0.4)',
    dark: 'rgba(255, 255, 255, 0.38)',
  },

  { name: '--oc-annotation-label', light: '#333333', dark: '#d1d5db' },
  { name: '--oc-annotation-muted', light: '#6b7280', dark: '#9ca3af' },
  { name: '--oc-annotation-leader', light: '#8f8f8f', dark: '#9aa0a6' },
  { name: '--oc-annotation-rule', light: '#888888', dark: '#9ca3af' },
  { name: '--oc-annotation-range-fill', light: '#f0c040', dark: '#f0c040' },
  { name: '--oc-annotation-marker-fill', light: '#ffffff', dark: '#09090b' },
  { name: '--oc-annotation-plate', light: '#ffffff', dark: '#09090b' },
  { name: '--oc-eyebrow-size', light: '11px' },
  { name: '--oc-eyebrow-weight', light: '500' },
  { name: '--oc-eyebrow-tracking', light: '0.08em' },

  { section: 'Surfaces (light mode defaults)', name: '--oc-bg', light: '#ffffff', dark: '#09090b' },
  { name: '--oc-card', light: '#ffffff', dark: '#111113' },
  {
    name: '--oc-secondary',
    light: '#f4f4f5',
    dark: '#27272a',
    comment: 'zinc-100, raised surface',
  },

  {
    section: `Text levels. Names invert across modes: in light mode "muted" sits at
   * a lighter zinc step than "subtle" because both are picked relative to
   * the active background, not from a fixed lightness ladder. The intent
   * is "muted = first step away from primary text"; "subtle = next step
   * down"; etc.
   *
   *   Light mode: text=zinc-950, secondary=zinc-700, muted=zinc-500,
   *               subtle=zinc-400, faint=zinc-300
   *   Dark mode (dark.css): inverts the surface tokens but keeps the same
   *               muted -> subtle -> faint progression away from primary.`,
    name: '--oc-text',
    light: '#09090b',
    dark: '#f7f8f8',
  },
  { name: '--oc-text-secondary', light: '#3f3f46', dark: '#d0d6e0' },
  { name: '--oc-text-muted', light: '#71717a', dark: '#a1a1aa' },
  { name: '--oc-text-faint', light: '#d4d4d8', dark: '#52525b' },

  {
    section: `Derived neutral ramp. Named by the share of *text* in a text-toward-
   * background mix: 100 is nearly the background, 800 is nearly the text.
   * These static values are the mix against the default surfaces; mounts
   * restamp them from ResolvedTheme.colors.neutral, which a custom warm or
   * cool theme derives from its own text/background pair.`,
    name: '--oc-gray-100',
    light: '#f0f0f0',
    dark: '#171719',
  },
  { name: '--oc-gray-200', light: '#e1e1e2', dark: '#262627' },
  { name: '--oc-gray-300', light: '#c9c9c9', dark: '#3d3e3f' },
  { name: '--oc-gray-400', light: '#9d9d9d', dark: '#68696a' },
  { name: '--oc-gray-600', light: '#787879', dark: '#8c8c8d' },
  { name: '--oc-gray-800', light: '#474748', dark: '#bcbcbd' },

  {
    section: 'Lines',
    name: '--oc-gridline',
    light: 'rgba(0, 0, 0, 0.05)',
    dark: 'rgba(255, 255, 255, 0.06)',
  },
  {
    name: '--oc-axis',
    light: 'rgba(0, 0, 0, 0.14)',
    dark: 'rgba(255, 255, 255, 0.14)',
    comment: 'hairline = theme.colors.hairline, not the tick-label ink',
  },
  {
    name: '--oc-border',
    light: 'rgba(0, 0, 0, 0.08)',
    dark: 'rgba(255, 255, 255, 0.1)',
  },
  {
    name: '--oc-border-radius',
    light: '8px',
    comment: 'containers and tooltips; marks use --oc-radius-sm',
  },

  { section: 'Radius ladder', name: '--oc-radius-sm', light: '2px' },
  { name: '--oc-radius-md', light: '6px' },
  { name: '--oc-radius-lg', light: 'var(--oc-border-radius)' },
  { name: '--oc-radius-full', light: '999px' },

  {
    section: 'Brand and semantic',
    name: '--oc-accent',
    light: '#06b6d4',
    dark: '#06b6d4',
  },
  {
    name: '--oc-accent-strong',
    light: '#0891b2',
    dark: '#06b6d4',
    comment: 'darker cyan for line strokes on light bg',
    consumers: 'stamped via adaptForLightLineStroke',
  },
  {
    name: '--oc-positive',
    light: '#15803d',
    dark: '#4ade80',
    comment: 'kept equal to DEFAULT_THEME.colors.positive (token-theme-parity test)',
  },
  { name: '--oc-negative', light: '#dc2626', dark: '#f87171' },
  {
    name: '--oc-positive-tint',
    light: 'color-mix(in srgb, var(--oc-positive) 10%, var(--oc-bg))',
    comment: 'delta chip background',
  },
  {
    name: '--oc-negative-tint',
    light: 'color-mix(in srgb, var(--oc-negative) 10%, var(--oc-bg))',
  },
  { name: '--oc-focus', light: '#3b82f6', dark: '#60a5fa' },
  {
    name: '--oc-focus-ring',
    light: 'rgba(59, 130, 246, 0.1)',
    comment: 'static, intentionally NOT derived from --oc-focus and NOT flipped in dark mode',
  },
  {
    name: '--oc-focus-ring-strong',
    light: 'rgba(59, 130, 246, 0.25)',
  },
  {
    name: '--oc-editable-hover',
    light: 'rgba(79, 70, 229, 0.35)',
    comment: 'edit-mode hover outline, indigo one-off',
  },

  {
    section: 'Spacing scale (4px base) — only --oc-space-2/4 are consumed (JS-stamped)',
    name: '--oc-space-2',
    light: '8px',
    consumers:
      'stamped at mount from theme.spacing (theme-tokens.ts); component CSS must NOT consume these',
  },
  {
    name: '--oc-space-4',
    light: '16px',
    consumers:
      'stamped at mount from theme.spacing (theme-tokens.ts); component CSS must NOT consume these',
  },

  {
    section: `Hover language. The hovered element goes to full ink; the rest of its
   * group drops to --oc-hover-dim over --oc-hover-duration. Maps override the
   * dim locally (3000 county paths at 0.3 reads as a blackout, not a hint).`,
    name: '--oc-hover-dim',
    light: '0.3',
  },
  { name: '--oc-hover-duration', light: '140ms' },
  { name: '--oc-map-hover-dim', light: '0.75' },

  {
    section: 'Interactive states',
    name: '--oc-hover-bg',
    light: 'rgba(0, 0, 0, 0.025)',
    dark: 'rgba(255, 255, 255, 0.05)',
  },
  {
    name: '--oc-tooltip-bg',
    light: 'rgba(255, 255, 255, 0.88)',
    dark: 'rgba(17, 17, 19, 0.92)',
  },
  {
    name: '--oc-tooltip-border',
    light: 'rgba(0, 0, 0, 0.08)',
    dark: 'rgba(255, 255, 255, 0.08)',
  },
  {
    name: '--oc-tooltip-shadow',
    light: '0 2px 8px rgba(0, 0, 0, 0.08), 0 0 1px rgba(0, 0, 0, 0.12)',
    dark: '0 2px 8px rgba(0, 0, 0, 0.3), 0 0 1px rgba(0, 0, 0, 0.4)',
  },
  { name: '--oc-tooltip-text', light: '#09090b', dark: '#f7f8f8' },
  { name: '--oc-legend-text', light: '#3f3f46', dark: '#d0d6e0' },
])();
