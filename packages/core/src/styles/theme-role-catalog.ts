/**
 * The documented registry of publisher theme roles. Each public CSS name is
 * classified once: a shared role with its canonical typed path, kind and
 * bounds; a role derived from others; a CSS-only interface utility; or a
 * motion control. `bun run generate:tokens` projects the shared roles into
 * `host-roles.generated.ts` and renders `docs/theme-roles.md` from this file.
 *
 * Only the generator and tests import this module. Its prose never reaches a
 * bundle, and it imports no generated output so a clean checkout can run the
 * generator.
 */

import { type Bounds, FONT_SIZE, FONT_WEIGHT, SPACE, TRACKING } from '../theme/validation/bounds';
import type { HostRole } from './host-roles';

/** How a role takes part in theming. */
export type RoleClass = 'shared' | 'derived' | 'ui' | 'motion';

/** What a change to the role can affect. */
export type Measurement = 'layout' | 'paint' | 'none';

type Path = readonly (string | number)[];

/** One documented role. */
export interface ThemeRoleDef {
  /** Public CSS custom property. */
  readonly name: string;
  readonly role: RoleClass;
  /** Canonical `ThemeConfig` path a shared role reads and writes. */
  readonly path?: Path;
  /** Value kind of a shared role's host input. */
  readonly kind?: HostRole['kind'];
  readonly bounds?: Bounds;
  /**
   * Where `ResolvedTheme` holds the role's effective value, when that differs
   * from `path` or the role has no input. Parity tests compare the stylesheet
   * default against it in both modes.
   */
  readonly resolved?: Path;
  readonly measurement: Measurement;
  /** What omitting or clearing the role does. */
  readonly clear: string;
  /** How the dark value or the derived value comes about. */
  readonly derivation: string;
  /** Files, relative to `packages/`, that read the role or its typed leaf. */
  readonly consumers: readonly string[];
}

const NEXT_SOURCE = 'Omit to use the next lower source. No null clear.';
const SAME_IN_BOTH = 'Mode independent.';
const ADAPTED =
  'Light default from the theme; dark mode adapts it unless a { light, dark } pair is authored.';
const NOT_AN_INPUT = 'Not an input; recomputed from its sources.';
const STATIC = 'Stylesheet only; no typed counterpart.';

const STAMP = 'vanilla/src/theme-tokens.ts';
const EXPORT = 'vanilla/src/theme-style-block.ts';
const CHROME = 'core/src/layout/chrome.ts';
const HOST = 'core/src/theme/resolution/host.ts';
const ROLES = 'core/src/theme/resolution/roles.ts';
const NEUTRAL = 'core/src/colors/neutral.ts';
const MEASURE = 'vanilla/src/measure-text.ts';
const ENDPOINTS = 'engine/src/endpoint-labels/compute.ts';

function shared(
  name: string,
  path: Path,
  kind: HostRole['kind'],
  consumers: readonly string[],
  extra: Partial<ThemeRoleDef> = {},
): ThemeRoleDef {
  const numeric = kind === 'length' || kind === 'weight' || kind === 'number';
  return {
    name,
    role: 'shared',
    path,
    kind,
    measurement: numeric || kind === 'family' ? 'layout' : 'paint',
    clear: NEXT_SOURCE,
    derivation: numeric || kind === 'family' ? SAME_IN_BOTH : ADAPTED,
    consumers,
    ...extra,
  };
}

/** The general `fonts.sizes` key a chrome element also answers to, if any. */
const GENERAL_SIZE = { title: 'title', subtitle: 'subtitle', source: 'small', eyebrow: undefined };

function chromeText(element: keyof typeof GENERAL_SIZE): ThemeRoleDef[] {
  const consumers = [CHROME, STAMP, EXPORT];
  const general = GENERAL_SIZE[element];
  return [
    shared(`--oc-${element}-size`, ['chrome', element, 'fontSize'], 'length', consumers, {
      bounds: FONT_SIZE,
      clear: general
        ? `${NEXT_SOURCE} An authored fonts.sizes.${general} also beats a host size.`
        : NEXT_SOURCE,
    }),
    shared(`--oc-${element}-weight`, ['chrome', element, 'fontWeight'], 'weight', consumers, {
      bounds: FONT_WEIGHT,
    }),
  ];
}

function color(name: string, key: string, consumers: readonly string[]): ThemeRoleDef {
  return shared(name, ['colors', key], 'color', [ROLES, ...consumers]);
}

function seriesSlots(): ThemeRoleDef[] {
  return [0, 1, 2, 3, 4, 5].flatMap((slot) => [
    shared(`--oc-series-${slot + 1}`, ['colors', 'categorical', slot], 'color', [HOST], {
      clear: `${NEXT_SOURCE} A stroke supplies this slot's fill unless a fill is supplied.`,
      derivation: 'Dark mode uses the dark palette slot unless an authored pair applies.',
    }),
    shared(`--oc-series-${slot + 1}-fill`, ['colors', 'categoricalFill', slot], 'color', [HOST], {
      clear: `${NEXT_SOURCE} A fill alone leaves the slot's stroke unchanged.`,
      derivation: 'Dark mode uses the dark fill slot unless an authored pair applies.',
    }),
  ]);
}

function derived(
  name: string,
  resolved: Path | undefined,
  derivation: string,
  consumers: readonly string[],
): ThemeRoleDef {
  return {
    name,
    role: 'derived',
    resolved,
    measurement: 'none',
    clear: NOT_AN_INPUT,
    derivation,
    consumers,
  };
}

function ui(name: string, consumers: readonly string[], derivation = STATIC): ThemeRoleDef {
  return {
    name,
    role: 'ui',
    measurement: 'none',
    clear: 'Omit to keep the stylesheet default.',
    derivation,
    consumers,
  };
}

function motion(name: string, consumers: readonly string[]): ThemeRoleDef {
  return {
    name,
    role: 'motion',
    measurement: 'none',
    clear: 'Omit to keep the stylesheet default.',
    derivation: SAME_IN_BOTH,
    consumers,
  };
}

function neutralRamp(): ThemeRoleDef[] {
  return [100, 200, 300, 400, 600, 800].map((level) =>
    derived(
      `--oc-gray-${level}`,
      ['colors', 'neutral', level],
      'Mix of text toward the reference surface.',
      [NEUTRAL, STAMP],
    ),
  );
}

const EASING = 'vanilla/src/animation-vars.ts';
const ANIMATION_CSS = 'core/src/styles/animation.css';

/** Every public theme role, shared roles first within each group. */
export const THEME_ROLES: readonly ThemeRoleDef[] = [
  shared('--oc-font-family', ['fonts', 'family'], 'family', [STAMP, EXPORT, MEASURE]),
  shared('--oc-font-mono', ['fonts', 'mono'], 'family', [STAMP, EXPORT]),
  ...chromeText('title'),
  ...chromeText('subtitle'),
  ...chromeText('eyebrow'),
  ...chromeText('source'),
  shared(
    '--oc-body-size',
    ['fonts', 'sizes', 'body'],
    'length',
    ['engine/src/layout/axes.ts', STAMP, EXPORT],
    { bounds: FONT_SIZE },
  ),
  shared(
    '--oc-axis-tick-size',
    ['fonts', 'sizes', 'axisTick'],
    'length',
    ['engine/src/layout/axes.ts', 'engine/src/layout/plan.ts'],
    { bounds: FONT_SIZE },
  ),
  shared(
    '--oc-endpoint-label-size',
    ['fonts', 'sizes', 'endpointLabel'],
    'length',
    [ENDPOINTS, STAMP],
    { bounds: FONT_SIZE },
  ),
  shared(
    '--oc-endpoint-value-size',
    ['fonts', 'sizes', 'endpointValue'],
    'length',
    [ENDPOINTS, STAMP],
    { bounds: FONT_SIZE },
  ),
  shared('--oc-endpoint-entry-gap', ['spacing', 'endpointEntryGap'], 'length', [ENDPOINTS, STAMP], {
    bounds: SPACE,
  }),
  shared('--oc-endpoint-value-gap', ['spacing', 'endpointValueGap'], 'length', [ENDPOINTS, STAMP], {
    bounds: SPACE,
  }),
  shared(
    '--oc-endpoint-column-gap',
    ['spacing', 'endpointColumnGap'],
    'length',
    [ENDPOINTS, 'engine/src/layout/frame.ts', STAMP],
    { bounds: SPACE },
  ),
  shared('--oc-border-radius', ['borderRadius'], 'length', [STAMP, EXPORT], {
    bounds: SPACE,
    measurement: 'paint',
  }),
  shared('--oc-bg', [], 'surface', ['engine/src/charts/utils.ts', STAMP, EXPORT], {
    resolved: ['colors', 'neutral', 'surface'],
    clear: `${NEXT_SOURCE} An opaque authored colors.background takes priority for contrast.`,
    derivation:
      'Opaque reference surface for neutral ink and knockouts. Never paints the canvas; colors.background keeps its own paint and transparency.',
  }),
  color('--oc-text', 'text', [STAMP, EXPORT, 'engine/src/legend/compute.ts']),
  color('--oc-text-muted', 'axis', [STAMP, EXPORT, 'engine/src/layout/axes.ts']),
  color('--oc-gridline', 'gridline', [STAMP, EXPORT, 'engine/src/layout/axes.ts']),
  color('--oc-axis', 'hairline', [STAMP, EXPORT]),
  color('--oc-gridline-zero', 'gridlineZero', [STAMP]),
  color('--oc-positive', 'positive', [STAMP, EXPORT, 'engine/src/compiler/sparkline-defaults.ts']),
  color('--oc-negative', 'negative', [STAMP, EXPORT, 'engine/src/compiler/sparkline-defaults.ts']),
  ...(
    [
      ['label', 'annotationLabel'],
      ['muted', 'annotationMuted'],
      ['leader', 'annotationLeader'],
      ['rule', 'annotationRule'],
      ['range-fill', 'annotationRangeFill'],
      ['marker-fill', 'annotationMarkerFill'],
      ['plate', 'annotationPlate'],
    ] as const
  ).map(([suffix, key]) => color(`--oc-annotation-${suffix}`, key, [STAMP])),
  {
    ...shared('--oc-map-no-data-fill', ['colors', 'mapNoDataFill'], 'color', [
      'engine/src/geo/compile-geo-map.ts',
    ]),
    resolved: ['colors', 'neutral', 100],
    clear: 'Omit to derive from neutral[100] of the active theme.',
  },
  {
    ...shared('--oc-map-no-data-hatch', ['colors', 'mapNoDataHatch'], 'color', [
      'engine/src/geo/compile-geo-map.ts',
    ]),
    resolved: ['colors', 'neutral', 300],
    clear: 'Omit to derive from neutral[300] of the active theme.',
  },
  color('--oc-map-interior-border', 'mapInteriorBorder', ['engine/src/geo/compile-geo-map.ts']),
  color('--oc-map-outline-border', 'mapOutlineBorder', ['engine/src/geo/compile-geo-map.ts']),
  ...seriesSlots(),

  derived(
    '--oc-text-secondary',
    ['colors', 'neutral', 'secondary'],
    'Neutral ramp step from text and the reference surface.',
    [NEUTRAL, STAMP, EXPORT],
  ),
  derived(
    '--oc-text-faint',
    ['colors', 'neutral', 'faint'],
    'Neutral ramp step from text and the reference surface.',
    [NEUTRAL, STAMP, EXPORT],
  ),
  derived(
    '--oc-border',
    ['colors', 'neutral', 'border'],
    'Neutral border from text and the reference surface.',
    [NEUTRAL, STAMP, EXPORT],
  ),
  ...neutralRamp(),
  derived(
    '--oc-legend-text',
    ['colors', 'neutral', 'secondary'],
    'Equals neutral.secondary for the default theme. Exports write the mode default.',
    [EXPORT, 'vanilla/src/renderers/svg-dom.ts'],
  ),
  derived('--oc-tooltip-text', ['colors', 'text'], 'Equals colors.text for the default theme.', [
    'core/src/styles/tooltip.css',
  ]),
  derived('--oc-positive-tint', undefined, 'color-mix of --oc-positive into --oc-bg.', [
    'core/src/styles/table.css',
  ]),
  derived('--oc-negative-tint', undefined, 'color-mix of --oc-negative into --oc-bg.', [
    'core/src/styles/table.css',
  ]),
  derived(
    '--oc-accent-strong',
    undefined,
    'Darkened --oc-accent for line strokes on light surfaces.',
    [STAMP, EXPORT],
  ),
  derived(
    '--oc-space-2',
    undefined,
    'Stamped as twice spacing.chromeGap when that leaf is authored.',
    [STAMP, EXPORT],
  ),
  derived('--oc-space-4', undefined, 'Stamped from spacing.padding when that leaf is authored.', [
    STAMP,
    EXPORT,
  ]),

  ui(
    '--oc-accent',
    [STAMP, EXPORT],
    'Interface accent. Stamped from colors.categorical[0] when a palette is authored; never sets the data palette.',
  ),
  shared(
    '--oc-title-tracking',
    ['chrome', 'title', 'letterSpacing'],
    'length',
    [CHROME, STAMP, EXPORT, 'vanilla/src/renderers/svg-dom.ts'],
    {
      bounds: TRACKING,
      derivation: 'The default scales with the rendered font. Explicit lengths use CSS pixels.',
    },
  ),
  shared(
    '--oc-eyebrow-tracking',
    ['chrome', 'eyebrow', 'letterSpacing'],
    'length',
    [CHROME, STAMP, EXPORT, 'vanilla/src/renderers/svg-dom.ts'],
    {
      bounds: TRACKING,
      derivation: 'The default scales with the rendered font. Explicit lengths use CSS pixels.',
    },
  ),
  ui('--oc-card', ['core/src/styles/series-search.css']),
  ui('--oc-secondary', ['core/src/styles/series-search.css']),
  ui('--oc-radius-sm', ['core/src/styles/base.css']),
  ui('--oc-radius-md', ['core/src/styles/table.css']),
  ui('--oc-radius-lg', ['core/src/styles/tooltip.css'], 'Follows --oc-border-radius.'),
  ui('--oc-radius-full', ['core/src/styles/table.css']),
  ui('--oc-focus', ['core/src/styles/interaction.css']),
  ui(
    '--oc-focus-ring',
    ['core/src/styles/table.css'],
    'Static; not derived from --oc-focus and the same in both modes.',
  ),
  ui('--oc-focus-ring-strong', ['core/src/styles/graph.css'], 'Static; the same in both modes.'),
  ui('--oc-editable-hover', ['core/src/styles/interaction.css']),
  ui('--oc-hover-dim', ['core/src/styles/interaction.css']),
  ui('--oc-map-hover-dim', ['core/src/styles/interaction.css']),
  ui('--oc-hover-bg', ['core/src/styles/table.css']),
  ui('--oc-tooltip-bg', ['core/src/styles/tooltip.css']),
  ui('--oc-tooltip-border', ['core/src/styles/tooltip.css']),
  ui('--oc-tooltip-shadow', ['core/src/styles/tooltip.css']),

  motion('--oc-ease-smooth', [EASING, ANIMATION_CSS]),
  motion('--oc-ease-snappy', [EASING]),
  motion('--oc-ease-gentle', [EASING]),
  motion('--oc-ease-snap', [ANIMATION_CSS]),
  motion('--oc-ease-punch', [ANIMATION_CSS]),
  motion('--oc-ease-glide', [ANIMATION_CSS]),
  motion('--oc-animation-duration', [EASING, ANIMATION_CSS]),
  motion('--oc-animation-stagger', [EASING, ANIMATION_CSS]),
  motion('--oc-annotation-delay', [EASING, ANIMATION_CSS]),
  motion('--oc-hover-duration', ['core/src/styles/interaction.css']),
];
