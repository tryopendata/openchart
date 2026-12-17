/**
 * Choreography table: every entrance role, its keyframe, curve, durations and
 * delay rule, in one place.
 *
 * `scripts/generate-motion-css.mjs` emits `styles/keyframes.css`,
 * `styles/animation.css` and `styles/table-animation.css` from KEYFRAMES and
 * ENTRANCE_ROLES. GIF export, the canvas entrance and the cleanup timer read
 * the same data through `entranceTiming`, `entranceEndMs`, `evalRoleEase` and
 * `evalKeyframes`, so the CSS and the JS paths cannot drift.
 *
 * Delays keyed to a parent's tween are progress points ("when the parent
 * reaches p"), resolved through the parent's actual curve for the phase
 * (`invertRoleEase`), never a raw fraction of the duration. CSS can't invert a
 * curve, so renderers stamp the resolved offsets (`entranceAnchorVars`); the
 * generated CSS falls back to the default `smooth` resolution.
 */

import {
  type CurveName,
  evalCubicBezier,
  evalCurve,
  invertCurve,
  isMonotoneCurve,
  type MonotoneCurveName,
} from './curves';
import type { KeyframeName } from './keyframes';
import { ROLE_CSS, ROLE_MATCH } from './role-styles';
import type { MotionPhase } from './sample';
import { sampleMotion } from './sample';
import { KEYFRAME_SETTLE } from './settle-fractions.generated';
import { MAP_POINT_STAGGER_FALLBACK_MS, MAP_SWEEP_BUDGET_MS, mapFeatureDuration } from './stagger';

export { evalCubicBezier } from './curves';
export type {
  KeyframeDef,
  KeyframeName,
  KeyframeProperty,
  KeyframeStop,
  KeyframeValue,
} from './keyframes';
export { evalKeyframes, KEYFRAMES, keyframeProperties, keyframeValueToCSS } from './keyframes';

// ---------------------------------------------------------------------------
// Roles
// ---------------------------------------------------------------------------

export type EntranceRole =
  | 'bar'
  | 'bar-h'
  | 'cell'
  | 'stack-reveal'
  | 'stack-reveal-h'
  | 'line-area'
  | 'arc'
  | 'point'
  | 'line-point'
  | 'text'
  | 'rule'
  | 'tick'
  | 'label'
  | 'arc-label'
  | 'endpoint-label'
  | 'annotation'
  | 'tilemap-tile'
  | 'map-feature'
  | 'map-bulk'
  | 'map-border'
  | 'map-point'
  | 'map-line'
  | 'sankey-node'
  | 'sankey-link'
  | 'barlist-row'
  | 'barlist-bar'
  | 'table-chrome'
  | 'table-thead'
  | 'table-row'
  | 'table-cell'
  | 'table-heatmap-cell'
  | 'table-bar-fill'
  | 'table-sparkline'
  | 'table-sparkline-dot'
  | 'table-search-pagination';

/** The easing a role's CSS uses. */
export type RoleTiming =
  /** The author's ease: `var(--oc-animation-ease, var(--oc-ease-smooth))` (spring-aware). */
  | { kind: 'author' }
  /** A registry curve regardless of the author's ease (annotations). */
  | { kind: 'curve'; curve: CurveName }
  /** A fixed CSS timing function, with its cubic-bezier control points for JS. */
  | { kind: 'css'; css: string; bezier: readonly [number, number, number, number] };

/** Animation duration of a role, from the base duration D. */
export type DurationRule = { kind: 'base'; factor: number } | { kind: 'fixed'; ms: number };

/**
 * When a role starts, relative to something else's tween. Never a raw
 * fraction of the duration: a progress point is resolved through the
 * parent's actual curve, so it means "when the parent has visibly got there"
 * whichever ease the author picked.
 */
export type DelayAnchor =
  /**
   * When the parent role's tween reaches `progress`. The parent is taken at
   * index 0 (its stagger is the child's own), or at the context's
   * `lastMarkIndex` with `ofLast` (annotations wait for the last mark).
   */
  | { kind: 'progress'; progress: number; of: EntranceRole; ofLast?: boolean }
  /** A progress point of the map feature sweep: `progress * MAP_SWEEP_BUDGET_MS`. */
  | { kind: 'sweep'; progress: number };

/** How entering elements of a role are spread out by index. */
export type StaggerRule =
  | 'none'
  /** `index * --oc-animation-stagger`, index from `--oc-mark-index`. */
  | 'mark'
  /** `index * --oc-animation-stagger`, index from `--oc-row-index` (tables). */
  | 'row'
  /** `index * --oc-point-stagger` (60ms fallback); the map stamps clampStaggerDelay. */
  | 'map-point'
  /** `index * --oc-line-stagger` (40ms fallback); the map stamps clampStaggerDelay. */
  | 'map-line'
  /** Stamped `--oc-map-delay`; JS: shuffled slot index * map stagger (mapSweepTiming). */
  | 'map-sweep'
  /** Stamped `--oc-tile-delay`; JS: the context's delayMs (tilemapTileDelays). */
  | 'tilemap-tile';

export interface DelayRule {
  /** Start at this anchor (omitted = at once), then add the stagger. */
  after?: DelayAnchor;
  /** Add `--oc-annotation-delay` (150ms fallback) on top. */
  plusAnnotationDelay?: boolean;
  stagger: StaggerRule;
}

export interface EntranceRoleDef {
  name: EntranceRole;
  /** Which generated stylesheet and root selector the rule lives under. */
  scope: 'chart' | 'table';
  /** Selectors relative to the scope root. */
  selectors: readonly string[];
  /**
   * Which declarations the CSS rule writes. `shorthand` writes the full
   * `animation` shorthand plus delay; a list writes only those longhands and
   * inherits the rest from an earlier, less specific role.
   */
  emit: 'shorthand' | readonly ('name' | 'duration' | 'timing' | 'delay')[];
  keyframe: KeyframeName;
  /** Bar-family roles play this keyframe when their group is horizontal. */
  horizontalKeyframe?: KeyframeName;
  timing: RoleTiming;
  /** What D is: the phase duration, or the map's capped feature duration. */
  durationBasis: 'phase' | 'map';
  duration: DurationRule;
  /**
   * A second, quick opacity animation on the same element and delay
   * (`oc-enter-fade-only` over `ms` on FADE_CURVE), so text is readable almost
   * at once while its geometry keeps settling. Needs `emit: 'shorthand'`.
   */
  fade?: { ms: number };
  delay: DelayRule;
  /** Descendant selectors whose own animation this role switches off. */
  suppress?: readonly string[];
  /** Accent roles (annotation markers and the like) may use overshooting curves such as `punch`. */
  accent?: boolean;
  comment?: string;
}

/** A role row with its derived fields. */
export interface EntranceRoleRow extends EntranceRoleDef {
  /** Share of the duration over which non-opacity properties move (0 if none). */
  geometryFraction: number;
  /** Share of the duration after which the keyframe's own opacity has settled (0 if none). */
  opacityFraction: number;
  /**
   * Role-scoped custom properties the generated CSS reads first: a full
   * per-element delay, a duration, and the root-stamped anchor offset
   * (`after`) that the anchor resolves to for this render's curve.
   */
  vars: { delay: string; duration: string; after: string };
}

/** Curve of the quick opacity track on roles with `fade`. */
export const FADE_CURVE: CurveName = 'snap';

/** The quick fade text and labels share: opaque well before their geometry settles. */
const TEXT_FADE_MS = 140;
/** Data labels fade in place after their mark lands. */
const LABEL_FADE_MS = 260;
/** Points: their only entrance is opacity. */
const POINT_FADE_MS = 300;
/** A grid cell's pop-in. */
const CELL_POP_MS = 400;
/** A pie/donut slice's fade-and-grow. */
const ARC_GROW_MS = 450;
/** A line point's pop. */
const LINE_POINT_POP_MS = 320;
/** Line points cascade left to right over this window once their line has drawn. */
export const LINE_POINT_CASCADE_MS = 240;

const AUTHOR: RoleTiming = { kind: 'author' };
const EASE_IN: RoleTiming = { kind: 'css', css: 'ease-in', bezier: [0.42, 0, 1, 1] };
const base = (factor: number): DurationRule => ({ kind: 'base', factor });
const fixed = (ms: number): DurationRule => ({ kind: 'fixed', ms });
const when = (of: EntranceRole, progress: number): DelayAnchor => ({
  kind: 'progress',
  progress,
  of,
});

// Keep CSS comments and selectors out of headless timing. The two keyed
// tables are exhaustive over EntranceRole and inherit this order.
type RoleSchedule = Omit<
  EntranceRoleDef,
  'selectors' | 'suppress' | 'horizontalKeyframe' | 'emit' | 'accent' | 'comment'
>;
const ROLE_DEFS: readonly RoleSchedule[] = /* @__PURE__ */ (() => [
  {
    name: 'bar',
    scope: 'chart',
    keyframe: 'oc-enter-bar',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'bar-h',
    scope: 'chart',
    keyframe: 'oc-enter-bar-h',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'cell',
    scope: 'chart',
    keyframe: 'oc-enter-cell',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: fixed(CELL_POP_MS),
    delay: { stagger: 'mark' },
  },
  {
    name: 'stack-reveal',
    scope: 'chart',
    keyframe: 'oc-enter-stack',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'stack-reveal-h',
    scope: 'chart',
    keyframe: 'oc-enter-stack-h',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'line-area',
    scope: 'chart',
    keyframe: 'oc-enter-line',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'arc',
    scope: 'chart',
    keyframe: 'oc-enter-arc',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: fixed(ARC_GROW_MS),
    delay: { stagger: 'mark' },
  },
  {
    name: 'point',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: fixed(POINT_FADE_MS),
    delay: { stagger: 'mark' },
  },
  {
    name: 'line-point',
    scope: 'chart',
    keyframe: 'oc-enter-pop',
    timing: { kind: 'curve', curve: 'punch' },
    durationBasis: 'phase',
    duration: fixed(LINE_POINT_POP_MS),
    delay: { after: when('line-area', 0.97), stagger: 'mark' },
  },
  {
    name: 'text',
    scope: 'chart',
    keyframe: 'oc-enter-rise',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    fade: { ms: TEXT_FADE_MS },
    delay: { stagger: 'mark' },
  },
  {
    name: 'rule',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.5),
    delay: { stagger: 'mark' },
  },
  {
    name: 'tick',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.5),
    delay: { stagger: 'mark' },
  },
  {
    name: 'label',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: fixed(LABEL_FADE_MS),
    delay: { after: when('bar', 0.995), stagger: 'mark' },
  },
  {
    name: 'arc-label',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: fixed(LABEL_FADE_MS),
    delay: { after: when('arc', 0.97), stagger: 'mark' },
  },
  {
    name: 'endpoint-label',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: fixed(POINT_FADE_MS),
    delay: { after: when('line-area', 0.95), stagger: 'mark' },
  },
  {
    name: 'annotation',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: { kind: 'curve', curve: 'glide' },
    durationBasis: 'phase',
    duration: fixed(300),
    delay: {
      after: { kind: 'progress', progress: 0.9, of: 'bar', ofLast: true },
      plusAnnotationDelay: true,
      stagger: 'none',
    },
  },
  {
    name: 'tilemap-tile',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: EASE_IN,
    durationBasis: 'phase',
    duration: base(0.35),
    delay: { stagger: 'tilemap-tile' },
  },
  {
    name: 'map-feature',
    scope: 'chart',
    keyframe: 'oc-enter-map-fill',
    timing: AUTHOR,
    durationBasis: 'map',
    duration: base(1),
    delay: { stagger: 'map-sweep' },
  },
  {
    name: 'map-bulk',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'map',
    duration: base(1),
    delay: { stagger: 'none' },
  },
  {
    name: 'map-border',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: EASE_IN,
    durationBasis: 'map',
    duration: base(0.4),
    delay: { after: { kind: 'sweep', progress: 0.6 }, stagger: 'none' },
  },
  {
    name: 'map-line',
    scope: 'chart',
    keyframe: 'oc-enter-map-line',
    timing: AUTHOR,
    durationBasis: 'map',
    duration: base(0.6),
    delay: { after: { kind: 'sweep', progress: 0.6 }, stagger: 'map-line' },
  },
  {
    name: 'map-point',
    scope: 'chart',
    keyframe: 'oc-enter-map-point',
    timing: AUTHOR,
    durationBasis: 'map',
    duration: base(0.4),
    delay: { after: { kind: 'sweep', progress: 0.65 }, stagger: 'map-point' },
  },
  {
    name: 'sankey-node',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'sankey-link',
    scope: 'chart',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { after: when('sankey-node', 0.5), stagger: 'mark' },
  },
  {
    name: 'barlist-row',
    scope: 'chart',
    keyframe: 'oc-enter-slide',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.6),
    fade: { ms: TEXT_FADE_MS },
    delay: { stagger: 'mark' },
  },
  {
    name: 'barlist-bar',
    scope: 'chart',
    keyframe: 'oc-enter-bar-h',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'mark' },
  },
  {
    name: 'table-chrome',
    scope: 'table',
    keyframe: 'oc-enter-fade',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.6),
    delay: { stagger: 'none' },
  },
  {
    name: 'table-thead',
    scope: 'table',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.4),
    delay: { stagger: 'none' },
  },
  {
    name: 'table-row',
    scope: 'table',
    keyframe: 'oc-table-enter-row',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { stagger: 'row' },
  },
  {
    name: 'table-cell',
    scope: 'table',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.5),
    delay: { stagger: 'row' },
  },
  {
    name: 'table-heatmap-cell',
    scope: 'table',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.7),
    delay: { after: when('table-row', 0.5), stagger: 'row' },
  },
  {
    name: 'table-bar-fill',
    scope: 'table',
    keyframe: 'oc-table-enter-bar-fill',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(1),
    delay: { after: when('table-row', 0.5), stagger: 'row' },
  },
  {
    name: 'table-sparkline',
    scope: 'table',
    keyframe: 'oc-enter-line',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.8),
    delay: { after: when('table-row', 0.7), stagger: 'row' },
  },
  {
    name: 'table-sparkline-dot',
    scope: 'table',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.3),
    delay: { after: when('table-sparkline', 0.95), stagger: 'row' },
  },
  {
    name: 'table-search-pagination',
    scope: 'table',
    keyframe: 'oc-enter-fade-only',
    timing: AUTHOR,
    durationBasis: 'phase',
    duration: base(0.5),
    delay: { stagger: 'none' },
  },
])();

/**
 * Names that would collide with a custom property the renderers already stamp
 * with a different meaning (`--oc-annotation-delay` is the gap after the marks,
 * read inside the annotation role's own fallback).
 */
const ROLE_VAR_OVERRIDES: Partial<
  Record<EntranceRole, { delay?: string; duration?: string; after?: string }>
> = {
  annotation: { delay: '--oc-annotation-enter-delay' },
};

/**
 * Role-scoped custom property names (`--oc-<role>-delay`, `-dur`, `-after`).
 * Scoped per role because custom properties inherit: a barlist bar sits inside
 * its row, a table cell inside its row, a segment inside a stack wrapper.
 */
export function roleVars(role: EntranceRole): { delay: string; duration: string; after: string } {
  const override = ROLE_VAR_OVERRIDES[role];
  return {
    delay: override?.delay ?? `--oc-${role}-delay`,
    duration: override?.duration ?? `--oc-${role}-dur`,
    after: override?.after ?? `--oc-${role}-after`,
  };
}

/**
 * Every entrance role, in CSS emission order (order matters for the cascade).
 * The settle shares come from the generated table, so building the rows never
 * loads the keyframes themselves.
 */
const SCHEDULES = /* @__PURE__ */ ROLE_DEFS.map((def) => {
  const [geometryFraction, opacityFraction] = KEYFRAME_SETTLE[def.keyframe];
  return { ...def, geometryFraction, opacityFraction, vars: roleVars(def.name) };
});

const TIMING_BY_NAME = /* @__PURE__ */ (() => new Map(SCHEDULES.map((row) => [row.name, row])))();

function schedule(role: EntranceRole) {
  const row = TIMING_BY_NAME.get(role);
  if (!row) throw new Error(`Unknown entrance role "${role}"`);
  return row;
}

/** Timing and selector data used by the version-matched browser cleanup pass. */
export const ENTRANCE_MATCHERS = /* @__PURE__ */ SCHEDULES.map((row) => ({
  ...row,
  ...ROLE_MATCH[row.name],
}));

/** Full public catalog in cascade order, including CSS emission and documentation. */
export const ENTRANCE_ROLES: readonly EntranceRoleRow[] = /* @__PURE__ */ ENTRANCE_MATCHERS.map(
  (row) => ({
    ...row,
    ...ROLE_CSS[row.name],
  }),
);

const ROLE_BY_NAME = /* @__PURE__ */ (() =>
  new Map(ENTRANCE_ROLES.map((row) => [row.name, row])))();

export function entranceRole(role: EntranceRole): EntranceRoleRow {
  const row = ROLE_BY_NAME.get(role);
  if (!row) throw new Error(`Unknown entrance role "${role}"`);
  return row;
}

// ---------------------------------------------------------------------------
// Timing
// ---------------------------------------------------------------------------

/** Inputs the CSS reads from stamped custom properties. Defaults are the CSS fallbacks. */
export interface EntranceTimingContext {
  /** `--oc-animation-stagger`, already clamped (clampStaggerDelay / mapSweepTiming). Default 80. */
  staggerMs?: number;
  /** `--oc-annotation-delay`. Default 150. */
  annotationDelayMs?: number;
  /** `--oc-point-stagger` for map points (clampStaggerDelay). Default 60. */
  pointStaggerMs?: number;
  /** `--oc-line-stagger` for map flows (clampStaggerDelay). Default 40. */
  lineStaggerMs?: number;
  /** Cumulative fraction of the route already revealed at a seam fragment's start. Default 0. */
  linePartStart?: number;
  /** Share of the map-line role duration allotted to this seam fragment. Default 1. */
  linePartFraction?: number;
  /** A per-element stamped delay (tilemap tiles: tilemapTileDelays). Default 0. */
  delayMs?: number;
  /**
   * A per-element stamped role delay (`--oc-<role>-delay`, e.g. a line point
   * keyed on its x). Replaces the whole delay rule, as the CSS does.
   */
  stampedDelayMs?: number;
  /** Root-stamped anchor offsets (`--oc-<role>-after`), per role. */
  afterMs?: Partial<Record<EntranceRole, number>>;
  /** Stagger index of the last mark, for anchors with `ofLast`. Default 0. */
  lastMarkIndex?: number;
}

export interface EntranceTiming {
  /** When the element starts, from the entrance start. */
  delayMs: number;
  /** The CSS animation-duration of the role's keyframe. */
  durationMs: number;
  /** How long non-opacity properties (clip, transform, fill) move; 0 if none. */
  geometryMs: number;
  /** How long until opacity settles; 0 if opacity doesn't animate. */
  opacityMs: number;
  /** Duration of the separate quick fade track; 0 when the role has none. */
  fadeMs: number;
}

const DEFAULT_STAGGER_MS = 80;
const DEFAULT_ANNOTATION_DELAY_MS = 150;

/** Round away float noise from inversion (1e-6 ms is far below a frame). */
function clean(ms: number): number {
  return Math.round(ms * 1e6) / 1e6;
}

/** The base duration D a role's CSS sees as `--oc-animation-duration`. */
export function roleBaseDuration(role: EntranceRole, phase: MotionPhase): number {
  return schedule(role).durationBasis === 'map'
    ? mapFeatureDuration(phase.duration)
    : phase.duration;
}

function roleDurationMs(role: EntranceRole, phase: MotionPhase): number {
  const row = schedule(role);
  return row.duration.kind === 'base'
    ? roleBaseDuration(role, phase) * row.duration.factor
    : row.duration.ms;
}

function staggerMs(rule: StaggerRule, index: number, ctx: EntranceTimingContext): number {
  switch (rule) {
    case 'none':
      return 0;
    case 'mark':
    case 'row':
      return index * (ctx.staggerMs ?? DEFAULT_STAGGER_MS);
    case 'map-point':
      return index * (ctx.pointStaggerMs ?? MAP_POINT_STAGGER_FALLBACK_MS);
    case 'map-line':
      return index * (ctx.lineStaggerMs ?? 40);
    case 'map-sweep':
      // Unstamped --oc-map-delay is 0ms, so no stagger without a context value.
      return index * (ctx.staggerMs ?? 0);
    case 'tilemap-tile':
      return ctx.delayMs ?? 0;
    default:
      return rule satisfies never;
  }
}

/** The context a parent role is timed in: shared inputs only, no per-element stamps. */
function parentContext(ctx: EntranceTimingContext): EntranceTimingContext {
  return {
    staggerMs: ctx.staggerMs,
    annotationDelayMs: ctx.annotationDelayMs,
    pointStaggerMs: ctx.pointStaggerMs,
    lineStaggerMs: ctx.lineStaggerMs,
    afterMs: ctx.afterMs,
    lastMarkIndex: ctx.lastMarkIndex,
  };
}

/**
 * When the element at `index` of a role has reached `progress` of its own
 * tween, in ms from the entrance start: its delay plus the first time its
 * curve reaches that progress.
 */
export function progressTimeMs(
  role: EntranceRole,
  index: number,
  phase: MotionPhase,
  context: EntranceTimingContext,
  progress: number,
): number {
  const { delayMs, durationMs } = entranceTiming(role, index, phase, context);
  return clean(delayMs + invertRoleEase(role, phase, progress) * durationMs);
}

/**
 * The index-free part of a role's delay: where its anchor lands for this
 * phase, in ms. This is what the renderer stamps as `--oc-<role>-after`.
 */
export function anchorMs(
  role: EntranceRole,
  phase: MotionPhase,
  context: EntranceTimingContext = {},
): number {
  const anchor = schedule(role).delay.after;
  if (!anchor) return 0;
  const stamped = context.afterMs?.[role];
  if (stamped !== undefined) return stamped;
  if (anchor.kind === 'sweep') return clean(anchor.progress * MAP_SWEEP_BUDGET_MS);
  const index = anchor.ofLast ? (context.lastMarkIndex ?? 0) : 0;
  return progressTimeMs(anchor.of, index, phase, parentContext(context), anchor.progress);
}

/**
 * Root custom properties for every anchored role in a scope: the anchor
 * offsets the generated CSS reads (`--oc-<role>-after`), resolved through
 * this phase's curve. CSS can't invert a curve, so the renderer does it here.
 */
export function entranceAnchorVars(
  phase: MotionPhase,
  context: EntranceTimingContext = {},
  scope: 'chart' | 'table' = 'chart',
): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const row of SCHEDULES) {
    if (row.scope !== scope || !row.delay.after) continue;
    vars[row.vars.after] = `${anchorMs(row.name, phase, context)}ms`;
  }
  return vars;
}

/**
 * Timing of the element at `index` of a role, in ms, matching what the
 * generated CSS computes from the stamped custom properties.
 */
export function entranceTiming(
  role: EntranceRole,
  index: number,
  phase: MotionPhase,
  context: EntranceTimingContext = {},
): EntranceTiming {
  const row = schedule(role);
  const wholeDuration = roleDurationMs(role, phase);
  const durationMs =
    role === 'map-line' ? wholeDuration * (context.linePartFraction ?? 1) : wholeDuration;
  let delayMs: number;
  if (context.stampedDelayMs !== undefined) {
    delayMs = context.stampedDelayMs;
  } else {
    delayMs = staggerMs(row.delay.stagger, index, context) + anchorMs(role, phase, context);
    if (row.delay.plusAnnotationDelay) {
      delayMs += context.annotationDelayMs ?? DEFAULT_ANNOTATION_DELAY_MS;
    }
  }
  if (role === 'map-line') delayMs += wholeDuration * (context.linePartStart ?? 0);
  const fadeMs = row.fade?.ms ?? 0;
  return {
    delayMs: clean(delayMs),
    durationMs: clean(durationMs),
    geometryMs: clean(durationMs * row.geometryFraction),
    opacityMs: clean(row.fade ? fadeMs : durationMs * row.opacityFraction),
    fadeMs,
  };
}

/** How many elements of a role animate, and the extremes that set its end. */
export interface EntranceRoleExtent {
  count: number;
  /** Highest index (default count - 1). */
  maxIndex?: number;
  /** Highest stamped delay (tilemap-tile). */
  maxDelayMs?: number;
  /** Highest per-element stamped role delay (`--oc-<role>-delay`). */
  maxStampedDelayMs?: number;
  /** How many of `count` carry a stamped role delay (default 0). */
  stampedCount?: number;
}

export interface EntranceEndContext
  extends Omit<EntranceTimingContext, 'delayMs' | 'stampedDelayMs'> {
  phase: MotionPhase;
  /** Elements per role: a count, or an extent. Roles with no elements are skipped. */
  roles: Partial<Record<EntranceRole, number | EntranceRoleExtent>>;
}

/**
 * When the last animated element finishes, in ms from the entrance start: the
 * max of `delay + duration` (or its fade, if longer) over every role present.
 * No buffer is added.
 */
export function entranceEndMs(context: EntranceEndContext): number {
  const { phase, roles, ...timing } = context;
  let end = 0;
  for (const [role, value] of Object.entries(roles) as [
    EntranceRole,
    number | EntranceRoleExtent,
  ][]) {
    const extent = typeof value === 'number' ? { count: value } : value;
    if (!(extent.count > 0)) continue;
    const index = extent.maxIndex ?? extent.count - 1;
    const endOf = (stampedDelayMs?: number) => {
      const t = entranceTiming(role, index, phase, {
        ...timing,
        delayMs: extent.maxDelayMs,
        stampedDelayMs,
      });
      return t.delayMs + Math.max(t.durationMs, t.fadeMs);
    };
    const stamped = extent.stampedCount ?? 0;
    if (stamped > 0 && extent.maxStampedDelayMs !== undefined) {
      end = Math.max(end, endOf(extent.maxStampedDelayMs));
    }
    if (extent.count > stamped) end = Math.max(end, endOf());
  }
  return clean(end);
}

// ---------------------------------------------------------------------------
// Easing per role
// ---------------------------------------------------------------------------

/**
 * The eased progress a role's CSS timing function gives at time progress t of
 * one keyframe segment. Author-eased roles follow the phase: a spring is
 * sampled over the base duration D (as `motionCSS` stamps it), otherwise the
 * registry curve. Mirrors the CSS, so it can overshoot on a spring.
 */
export function evalRoleEase(role: EntranceRole, phase: MotionPhase, t: number): number {
  const { timing } = schedule(role);
  switch (timing.kind) {
    case 'author': {
      if (phase.spring) {
        const d = roleBaseDuration(role, phase);
        const x = t < 0 ? 0 : t > 1 ? 1 : t;
        return sampleMotion({ duration: d, spring: phase.spring }, x * d).position;
      }
      return evalCurve(phase.ease ?? 'smooth', t);
    }
    case 'curve':
      return evalCurve(timing.curve, t);
    case 'css':
      return evalCubicBezier(timing.bezier, t);
    default:
      return timing satisfies never;
  }
}

/** First t in [0, 1] at which f reaches p (scan, then bisect). */
function firstReach(f: (t: number) => number, p: number): number {
  if (f(0) >= p) return 0;
  const steps = 256;
  let prev = 0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (f(t) >= p) {
      let lo = prev;
      let hi = t;
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2;
        if (f(mid) >= p) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    prev = t;
  }
  return 1;
}

/**
 * The first share of a role's tween at which its eased progress reaches p:
 * the inverse of `evalRoleEase`. Monotone registry curves invert exactly;
 * springs and CSS beziers are searched.
 */
export function invertRoleEase(role: EntranceRole, phase: MotionPhase, p: number): number {
  const { timing } = schedule(role);
  if (timing.kind === 'author' && !phase.spring) {
    return invertCurve(phase.ease ?? 'smooth', p);
  }
  if (timing.kind === 'curve' && isMonotoneCurve(timing.curve)) {
    return invertCurve(timing.curve as MonotoneCurveName, p);
  }
  return firstReach((t) => evalRoleEase(role, phase, t), p);
}

// ---------------------------------------------------------------------------
// Update transitions: exits, survivors, enters (D9)
// ---------------------------------------------------------------------------

/**
 * Default exit: a removed mark's ghost fades (and collapses, for rects and
 * arcs) over 120ms. `gentle` is the fast ease-out here: on a 120ms window
 * `snap`/`snappy` are ~90% done in under 25ms, which reads as a pop, not a
 * fade. Exit geometry goes through `sampleMotion`, so it stays in [from, to].
 */
export const EXIT_FADE_MS = 120;
export const EXIT_CURVE = 'gentle' as const satisfies MonotoneCurveName;

/** Marks entering during an update start once survivors reach this share of their tween's time. */
export const UPDATE_ENTER_START = 0.4;

/** When each track of an update transition runs, in ms from its start. */
export interface UpdateTimeline {
  /** Removal ghosts fade over [0, exitMs]. */
  exitMs: number;
  /** Survivors (and chrome, labels, color) start moving here. */
  updateDelayMs: number;
  /** Entering marks fade in from here... */
  enterDelayMs: number;
  /** ...over this long, ending with the survivors. */
  enterMs: number;
  /** End of the whole transition. */
  totalMs: number;
}

/**
 * Lay out an update transition. On `snap`, a survivor sliding into a removed
 * mark's slot touches the ghost within ~25ms (a bar's neighbour covers the
 * band gap at ~0.4 progress), so no fade short enough to run alongside it
 * can clear first. When the update removes marks, survivors therefore hold
 * until the exit has finished, and enters keep their place relative to the
 * survivors. Without removals there is nothing to clear and nothing waits.
 */
export function updateTimeline(
  update: MotionPhase,
  exit: MotionPhase,
  hasRemovals: boolean,
): UpdateTimeline {
  const updateDelayMs = hasRemovals ? Math.max(0, exit.duration) : 0;
  const enterLead = UPDATE_ENTER_START * update.duration;
  return {
    exitMs: exit.duration,
    updateDelayMs,
    enterDelayMs: updateDelayMs + enterLead,
    enterMs: update.duration - enterLead,
    totalMs: Math.max(updateDelayMs + update.duration, exit.duration),
  };
}
