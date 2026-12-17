/**
 * Project resolved theme values to the CSS properties read by each renderer.
 *
 * Live scopes never write publisher variables. Standalone maps preserve their
 * self-contained declarations without copying the page cascade.
 */

import type { ResolvedTheme, ThemeConfig } from '@opendata-ai/openchart-core';
import { adaptForLightLineStroke, cssTokenDefault } from '@opendata-ai/openchart-core';
import { chromeTracking, hasExplicitColor } from '@opendata-ai/openchart-core/internal';

/**
 * The opaque surface a theme paints on. A transparent theme background has no
 * color of its own, so it resolves to the static `--oc-bg` token for the mode --
 * the same value the engine's knockout strokes are cut in. Resolved once in
 * core, on `colors.neutral.surface`; this is a named read of it.
 */
export function resolvedSurface(theme: ResolvedTheme): string {
  return theme.colors.neutral.surface;
}

type StyledElement = HTMLElement | SVGElement;
const stamped = new WeakMap<
  StyledElement,
  Map<string, { previous: string; priority: string; value: string }>
>();

/** Write a complete private scope on publishers and authored leaves in static output. */
export function stampThemeProperties(
  el: StyledElement,
  theme: ResolvedTheme,
  kind?: 'table' | 'chart' | 'static',
): void {
  el.classList.toggle('oc-dark', theme.isDark);
  const { fonts, spacing, chrome, colors } = theme;
  const n = colors.neutral;
  const authored = theme._authored;
  const overrides = authored?.colors;
  const paletteAuthored = Array.isArray(overrides) || overrides?.categorical !== undefined;
  const colorAuthored = (key: keyof Exclude<ThemeConfig['colors'], string[] | undefined>) =>
    !Array.isArray(overrides) && overrides?.[key] !== undefined;
  const neutralAuthored = colorAuthored('text') || colorAuthored('background');
  const next = new Map<string, string>();

  // Live renderers read private properties. Standalone maps serialize only
  // authored properties, in the same order as their live counterparts.
  function token(name: `--oc-${string}`, value: string, includeInStatic: boolean) {
    if (kind !== 'static') next.set(`--_oc-${name.slice(5)}`, value);
    else if (includeInStatic) next.set(name, value);
  }

  function heading(role: 'title' | 'subtitle' | 'source' | 'eyebrow') {
    const custom = authored?.chrome?.[role];
    const fontSize =
      role === 'eyebrow' ? undefined : authored?.fonts?.sizes?.[role === 'source' ? 'small' : role];
    token(
      `--oc-${role}-size`,
      `${chrome[role].fontSize}px`,
      custom?.fontSize !== undefined || fontSize !== undefined,
    );
    token(`--oc-${role}-weight`, String(chrome[role].fontWeight), custom?.fontWeight !== undefined);
  }

  token('--oc-font-family', fonts.family, authored?.fonts?.family !== undefined);
  token('--oc-font-mono', fonts.mono, authored?.fonts?.mono !== undefined);
  heading('title');
  heading('subtitle');
  heading('source');
  token('--oc-body-size', `${fonts.sizes.body}px`, authored?.fonts?.sizes?.body !== undefined);
  token(
    '--oc-endpoint-label-size',
    `${fonts.sizes.endpointLabel}px`,
    authored?.fonts?.sizes?.endpointLabel !== undefined,
  );
  token(
    '--oc-endpoint-value-size',
    `${fonts.sizes.endpointValue}px`,
    authored?.fonts?.sizes?.endpointValue !== undefined,
  );
  token(
    '--oc-endpoint-entry-gap',
    `${spacing.endpointEntryGap}px`,
    authored?.spacing?.endpointEntryGap !== undefined,
  );
  token(
    '--oc-endpoint-value-gap',
    `${spacing.endpointValueGap}px`,
    authored?.spacing?.endpointValueGap !== undefined,
  );
  token(
    '--oc-endpoint-column-gap',
    `${spacing.endpointColumnGap}px`,
    authored?.spacing?.endpointColumnGap !== undefined,
  );
  heading('eyebrow');
  token('--oc-bg', resolvedSurface(theme), colorAuthored('background'));
  token('--oc-text', colors.text, colorAuthored('text'));
  token('--oc-text-muted', colors.axis, colorAuthored('axis'));
  token('--oc-text-secondary', n.secondary, neutralAuthored);
  token('--oc-text-faint', n.faint, neutralAuthored);
  token('--oc-border', n.border, neutralAuthored);
  for (const level of [100, 200, 300, 400, 600, 800] as const) {
    token(`--oc-gray-${level}`, n[level], neutralAuthored);
  }
  token('--oc-gridline', colors.gridline, colorAuthored('gridline'));
  token('--oc-axis', colors.hairline, colorAuthored('hairline'));
  token('--oc-border-radius', `${theme.borderRadius}px`, authored?.borderRadius !== undefined);

  // Only standalone maps derive the UI accent from the first data color.
  if (kind === 'static' && paletteAuthored) {
    const accent = colors.categorical[0] ?? cssTokenDefault('--oc-accent', 'light');
    next.set('--oc-accent', accent);
    next.set('--oc-accent-strong', adaptForLightLineStroke(accent));
  }
  token('--oc-positive', colors.positive, colorAuthored('positive'));
  token('--oc-negative', colors.negative, colorAuthored('negative'));
  token('--oc-space-2', `${spacing.chromeGap * 2}px`, authored?.spacing?.chromeGap !== undefined);
  token('--oc-space-4', `${spacing.padding}px`, authored?.spacing?.padding !== undefined);
  for (const key of [
    'annotationLabel',
    'annotationMuted',
    'annotationLeader',
    'annotationRule',
    'annotationRangeFill',
    'annotationMarkerFill',
    'annotationPlate',
    'gridlineZero',
    'mapNoDataFill',
    'mapNoDataHatch',
    'mapInteriorBorder',
    'mapOutlineBorder',
  ] as const) {
    const value = colors[key];
    if (value === undefined) continue;
    const name = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    const derived = key === 'annotationMarkerFill' || key === 'annotationPlate';
    token(`--oc-${name}`, value, colorAuthored(key) || (derived && neutralAuthored));
  }
  if (kind !== 'static') {
    next.set('--_oc-title-tracking', chromeTracking('title', chrome.title.letterSpacing));
    next.set('--_oc-eyebrow-tracking', chromeTracking('eyebrow', chrome.eyebrow.letterSpacing));
    next.set('--_oc-gridline-zero', colors.gridlineZero ?? colors.gridline);
    next.set('--_oc-legend-text', n.secondary);
    next.set('--_oc-tooltip-text', colors.text);
  }
  if (kind === 'table' && hasExplicitColor(theme, 'gridline')) {
    next.set('--_oc-border', theme.colors.gridline);
    next.set('--_oc-table-control-border', theme.colors.gridline);
  }
  const previous = stamped.get(el) ?? new Map();
  for (const [name, entry] of previous) {
    if (!next.has(name)) {
      restoreProperty(el, name, entry);
      previous.delete(name);
    }
  }
  for (const [name, value] of next) {
    const old = previous.get(name);
    previous.set(name, {
      previous: old?.previous ?? el.style.getPropertyValue(name),
      priority: old?.priority ?? el.style.getPropertyPriority(name),
      value,
    });
    if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
  }
  stamped.set(el, previous);
}

/** Remove only properties owned by this mount and leave later host changes intact. */
export function clearThemeProperties(el: StyledElement): void {
  for (const [name, entry] of stamped.get(el) ?? []) {
    restoreProperty(el, name, entry);
  }
  stamped.delete(el);
}

function restoreProperty(
  el: StyledElement,
  name: string,
  entry: { previous: string; priority: string; value: string },
): void {
  if (el.style.getPropertyValue(name) !== entry.value) return;
  if (entry.previous) el.style.setProperty(name, entry.previous, entry.priority);
  else el.style.removeProperty(name);
}
