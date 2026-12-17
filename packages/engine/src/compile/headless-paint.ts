/**
 * Authored paint for one headless compile. Registered roles (`var(--oc-text)`)
 * and `var()` fallbacks resolve against the operation's own theme scope, with no
 * DOM. A reference only a page can resolve (`var(--brand)`, `currentColor`)
 * stays as authored wherever the output paints it through CSS, so a browser SVG
 * still resolves it. Where the engine computes new colors from the value
 * instead (interpolated ramps and continuous scale ranges, table heatmaps and
 * category chips) or the family paints on canvas (graphs), the field falls back
 * to the value it takes when omitted and its path is reported once per operation.
 *
 * Callers run this after the family's authored check, so the spec it walks is
 * known to be valid. Inputs are never modified.
 */
import type { CompileOptions } from '@opendata-ai/openchart-core';
import { jsonPointer } from '@opendata-ai/openchart-core';
import { replaceField, shallowCopy } from '../paint/copy-on-write';
import { normalizeForCompile, type UnresolvedPaint } from '../paint/normalize';
import { deferIssues, OPTION_THEME_PATH, type ReportedIssue } from './theme-sources';

/** Diagnostic code for a paint field that needed a concrete color and fell back to its default. */
export const PAINT_FALLBACK_CODE = 'paint.unresolved';

const SUGGESTION =
  'Use a concrete color, a fallback such as var(--brand, #1b7fa3), or a theme role such as var(--oc-text).';

/** How a family consumes paint. */
export interface HeadlessPaintPolicy {
  /** The family paints every color on a canvas, so no field keeps a CSS reference. */
  canvas?: boolean;
  /**
   * A quantitative or temporal color channel without a scale type interpolates its range
   * (charts). Families that class such channels by default leave this unset.
   */
  rampsByDefault?: boolean;
}

/** The theme inputs paint resolves against. */
type PaintOptions = Pick<CompileOptions, 'theme' | 'hostTheme' | 'darkMode'>;

/** Marks options whose operation already resolved its paint, so nested entry points skip it. */
const PAINTED = Symbol('openchart.paintResolved');

type Tree = Record<string, unknown>;

function segmentsOf(pointer: string): string[] {
  return pointer
    .split('/')
    .slice(1)
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
}

function valueAt(root: unknown, path: readonly string[]): unknown {
  let node = root;
  for (const segment of path) {
    if (!node || typeof node !== 'object') return undefined;
    node = (node as Tree)[segment];
  }
  return node;
}

/** Where a spec theme starts in `segments`, past layer and override nesting, or -1. */
function specThemeAt(segments: readonly string[]): number {
  let index = 0;
  while (segments[index] === 'layer' || segments[index] === 'overrides') index += 2;
  return segments[index] === 'theme' ? index + 1 : -1;
}

const CONTINUOUS = ['quantitative', 'temporal'];
/** Scale types that interpolate between their range colors rather than painting each one. */
const INTERPOLATING = ['linear', 'log', 'pow', 'sqrt', 'symlog', 'sequential', 'time', 'utc'];

/** True when the color channel at `path` interpolates its scale range. */
function interpolatesRange(spec: unknown, path: readonly string[], policy: HeadlessPaintPolicy) {
  const channel = valueAt(spec, path) as Tree | undefined;
  const scale = channel?.scale as Tree | undefined;
  // Midpoint classes may need more stops than the author supplied.
  if (scale?.domainMid !== undefined && (spec as Tree)?.type === 'map') return true;
  const type = scale?.type;
  if (type !== undefined) return INTERPOLATING.includes(type as string);
  return !!policy.rampsByDefault && CONTINUOUS.includes(channel?.type as string);
}

/**
 * True when the engine computes colors from the field rather than painting it: a theme
 * sequential or diverging ramp, an interpolated scale range, a table heatmap palette or
 * category color, or any field of a canvas family.
 */
function needsConcrete(
  segments: readonly string[],
  themePath: readonly string[] | undefined,
  spec: unknown,
  policy: HeadlessPaintPolicy,
): boolean {
  if (policy.canvas) return true;
  if (themePath)
    return themePath[0] === 'colors' && ['sequential', 'diverging'].includes(themePath[1]);
  const range = segments.findIndex(
    (segment, index) => segment === 'scale' && segments[index + 1] === 'range',
  );
  if (range > 0) return interpolatesRange(spec, segments.slice(0, range), policy);
  return segments[0] === 'columns' && ['heatmap', 'categoryColors'].includes(segments[2]);
}

/**
 * The value an unresolved field falls back with: the field itself, or the light/dark pair or
 * array holding it, since those replace atomically.
 */
function fallbackUnit(root: unknown, segments: readonly string[], inTheme: boolean): string[] {
  let unit = [...segments];
  while (unit.length > 1) {
    const last = unit[unit.length - 1];
    const parent = unit.slice(0, -1);
    if (
      !Array.isArray(valueAt(root, parent)) &&
      !(inTheme && (last === 'light' || last === 'dark'))
    )
      break;
    unit = parent;
  }
  // A condition's color goes with its whole condition, leaving the channel's own value.
  const condition = unit.lastIndexOf('condition');
  return condition > 0 && unit[unit.length - 1] === 'value' ? unit.slice(0, condition + 1) : unit;
}

/** `root` without each path, copying only the containers along them. */
function withoutPaths<T>(root: T, paths: readonly string[][]): T {
  if (!paths.length || !root || typeof root !== 'object') return root;
  const copies = new Set<unknown>();
  const copy = (node: unknown): Tree => {
    if (copies.has(node)) return node as Tree;
    const next = shallowCopy(node);
    copies.add(next);
    return next;
  };
  const top = copy(root);
  for (const path of paths) {
    const chain: Tree[] = [top];
    for (const segment of path.slice(0, -1)) {
      const child = chain[chain.length - 1][segment];
      if (!child || typeof child !== 'object') break;
      const next = copy(child);
      replaceField(chain[chain.length - 1], segment, next);
      chain.push(next);
    }
    // An earlier removal already took this path's container.
    if (chain.length !== path.length) continue;
    const parent = chain[chain.length - 1];
    const key = path[path.length - 1];
    // A map midpoint requires a diverging scheme when the range falls away.
    if ((root as Tree).type === 'map' && key === 'range' && parent.domainMid !== undefined)
      parent.scheme ??= 'redBlue';
    delete parent[key];
  }
  return top as T;
}

interface Fallbacks {
  spec: string[][];
  theme: string[][];
  issues: ReportedIssue[];
}

function planFallbacks(
  unresolved: readonly UnresolvedPaint[],
  spec: unknown,
  theme: unknown,
  policy: HeadlessPaintPolicy,
): Fallbacks {
  const plan: Fallbacks = { spec: [], theme: [], issues: [] };
  const units = new Set<string>();
  for (const { path, expression } of unresolved) {
    const segments = segmentsOf(path);
    const fromOptions = path.startsWith(`${OPTION_THEME_PATH}/`);
    const local = fromOptions ? segments.slice(2) : segments;
    const themeAt = fromOptions ? 0 : specThemeAt(segments);
    const themePath = themeAt < 0 ? undefined : local.slice(themeAt);
    if (!needsConcrete(local, themePath, spec, policy)) continue;
    const unit = fallbackUnit(fromOptions ? theme : spec, local, !!themePath);
    const unitPath = fromOptions ? jsonPointer('options', 'theme', ...unit) : jsonPointer(...unit);
    if (!units.has(unitPath)) {
      units.add(unitPath);
      (fromOptions ? plan.theme : plan.spec).push(unit);
    }
    const message =
      `${JSON.stringify(expression)} needs a browser to compute this color, ` +
      `so ${unitPath === path ? 'this field' : unitPath} falls back to its default.`;
    plan.issues.push({
      code: PAINT_FALLBACK_CODE,
      path,
      message,
      suggestion: SUGGESTION,
      warningText: `Ignored paint at ${path}: ${message} ${SUGGESTION}`,
    });
  }
  return plan;
}

/**
 * Resolve the paint of one public compile on a copy, after its authored check and before any
 * layer, facet, playback frame or retry derives from it. Concrete-only fields that stay
 * unresolved fall back and are queued on the operation's report (see `reportThemeSources`).
 * Options from an operation that already resolved its paint are returned as given.
 *
 * @returns The spec and options to compile, and the fallbacks for callers that report on
 *   their own.
 */
export function resolveHeadlessPaint<S, O extends PaintOptions>(
  spec: S,
  options: O,
  policy: HeadlessPaintPolicy = {},
): { spec: S; options: O; issues: ReportedIssue[] } {
  if (!options || (options as { [PAINTED]?: true })[PAINTED]) return { spec, options, issues: [] };
  const cssOnly: UnresolvedPaint[] = [];
  const paint = normalizeForCompile(
    spec,
    {
      theme: options.theme,
      hostTheme: options.hostTheme,
      darkMode: options.darkMode,
    },
    cssOnly,
  );
  const plan = planFallbacks([...paint.unresolved, ...cssOnly], paint.spec, paint.theme, policy);
  deferIssues(options, plan.issues);
  return {
    spec: withoutPaths(paint.spec, plan.spec),
    options: { ...options, theme: withoutPaths(paint.theme, plan.theme), [PAINTED]: true },
    issues: plan.issues,
  };
}
