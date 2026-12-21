/**
 * Chart spec preparation: everything resolved from the authored spec before
 * the theme and layout. Sugar expansion, validation + normalization, data
 * transforms, the active breakpoint override, and the display-mode defaults
 * (animation, crosshair, watermark).
 */

import type {
  Breakpoint,
  ChartSpec,
  ChromeEconomy,
  CompileOptions,
  ResolvedAnimation,
  Transform,
} from '@opendata-ai/openchart-core';
import { getBreakpoint, resolveChromeEconomy } from '@opendata-ai/openchart-core';
import { mirrorSidesWarning } from '../charts/bar/mirror-sides';
import { assertChartInput, normalizeCheckedChart } from '../compiler/chart-kind';
import { authoredPath, LEAF_ORIGIN, type LeafOrigin } from '../compiler/layer-scope';
import { validatePreparedMeasures } from '../compiler/measure-plan';
import type { NormalizedChartSpec } from '../compiler/types';
import { invalidSpecError } from '../compiler/validation/collect';
import { validatePreparedLabelPlacement } from '../compiler/validation/label-placement';
import { runTransforms } from '../transforms';
import {
  applyBreakpointOverride,
  collectUserExplicit,
  effectiveChannels,
} from './breakpoint-overrides';
import {
  applySparklineLabelDefault,
  resolveChartAnimation,
  resolveCrosshair,
  watermarkResolver,
} from './display-defaults';
import type { InternalCompileOptions } from './internal-options';

import { type PanelRanks, rankObservations } from './rank';
import { emitSpecWarnings, planChart } from './spec-sugar';

/** A chart spec resolved up to (but not including) theme and layout. */
export interface PreparedChart {
  /** The authored spec after sugar expansion. */
  expandedSpec: ChartSpec;
  /** `expandedSpec` viewed as a record, for authored-field lookups. */
  rawSpec: Record<string, unknown>;
  /** Compile options with the spec's fixed width/height applied. */
  options: InternalCompileOptions;
  chartSpec: NormalizedChartSpec;
  breakpoint: Breakpoint;
  /** Local categorical orders for independent facet scales. */
  panelRanks?: PanelRanks;
  /** How much chrome the container can afford. */
  economy: ChromeEconomy;
  /** A breakpoint override authored annotations, so they render inline. */
  annotationsInline: boolean;
  /** Watermark at the container height. */
  watermark: boolean;
  /** Watermark at any container height (facets re-solve at a grown height). */
  watermarkAt: (height: number) => boolean;
  resolvedAnimation: ResolvedAnimation | undefined;
  crosshair: boolean;
}

/**
 * Apply top-level spec `width`/`height` (VL fixed-size sugar) as overrides on
 * the compile options. Returns the options untouched when the spec carries no
 * size.
 */
export function applySpecSize<T extends CompileOptions>(spec: unknown, options: T): T {
  if (!spec || typeof spec !== 'object') return options;
  const sized = spec as Record<string, unknown>;
  if (typeof sized.width !== 'number' && typeof sized.height !== 'number') return options;
  return {
    ...options,
    width: typeof sized.width === 'number' ? sized.width : options.width,
    height: typeof sized.height === 'number' ? sized.height : options.height,
  };
}

/** Mirrored bars whose transformed rows don't split into two sides draw a lopsided chart. */
function warnOnTransformedMirrorSides(
  chartSpec: NormalizedChartSpec,
  onWarn: CompileOptions['onWarn'],
): void {
  const color = chartSpec.encoding.color;
  if (chartSpec.markDef.mirror !== true || !color || !('field' in color)) return;
  const warning = mirrorSidesWarning(chartSpec.data, color.field);
  if (warning) emitSpecWarnings([warning], onWarn);
}

/**
 * Prepare an authored chart or layer document: validate it as written, then expand and
 * normalize it. Public entry points and direct callers with authored input use this.
 *
 * @throws {Error} The wrong-compiler error for another typed family, or "Invalid spec:" with
 *   one line per authored or semantic error.
 */
export function prepareChartSpec(
  spec: unknown,
  optionsInput: InternalCompileOptions,
): PreparedChart {
  assertChartInput(spec);
  return prepareCheckedChart(spec, optionsInput);
}

/**
 * Prepare a chart whose authored input already passed `assertChartInput` at a public
 * boundary, or a spec the engine derived from one: a layer leaf, a playback envelope or a
 * replanned pie. It is not validated again.
 */
export function prepareCheckedChart(
  spec: unknown,
  optionsInput: InternalCompileOptions,
): PreparedChart {
  const options = applySpecSize(spec, optionsInput);
  const breakpoint = getBreakpoint(options.width);
  const input = spec as Record<string, unknown>;
  const { effective, bp } = effectiveChannels(input, breakpoint);
  const sugarWarnings: string[] = [];
  const { expandedSpec, channels, beforeGrouping } = planChart(effective, sugarWarnings);

  // Normalize. Normalize-stage warnings (type mismatches,
  // beeswarm point budget, sparkline mark advice) surface through the same
  // console channel as the sugar warnings. Emit both together in one call so
  // dedup spans the whole compile: a message produced by both a sugar pass and
  // a normalize pass prints once, not once per stage.
  const {
    spec: normalized,
    expanded,
    warnings: normalizeWarnings,
  } = normalizeCheckedChart(expandedSpec);
  emitSpecWarnings([...sugarWarnings, ...normalizeWarnings], options.onWarn);

  let chartSpec = normalized;
  const rawSpec = expandedSpec;

  // Host mount/compile options override authored spec values.
  let watermark =
    options.watermark ?? (rawSpec.watermark !== undefined ? chartSpec.watermark : true);

  // Rank on the records that enter the aggregate, while all source fields
  // and the relative weights of panel and series groups are still available.
  const pipeline = (rawSpec.transform as Transform[] | undefined) ?? [];
  const observed = beforeGrouping
    ? runTransforms(chartSpec.data, pipeline.slice(0, beforeGrouping))
    : chartSpec.data;
  const { chart, panelRanks } = rankObservations(chartSpec, channels, observed);
  chartSpec = {
    ...chart,
    data:
      beforeGrouping < pipeline.length
        ? runTransforms(observed, pipeline.slice(beforeGrouping))
        : observed,
  };
  const measureErrors = validatePreparedMeasures(chartSpec, rawSpec);
  if (measureErrors.length) {
    const origin = (spec as { [LEAF_ORIGIN]?: LeafOrigin })[LEAF_ORIGIN];
    throw invalidSpecError(
      measureErrors.map((error) => {
        const channel = error.path.split('/')[2];
        const patch = (bp?.encoding as Record<string, { field?: string }> | undefined)?.[channel];
        const path =
          error.path.startsWith('/encoding/') && patch?.field !== undefined
            ? `${origin?.path ?? ''}/overrides/${breakpoint}${error.path}`
            : origin
              ? authoredPath(origin.scope, origin.path, error.path)
              : error.path;
        return { ...error, path };
      }),
    );
  }
  if (pipeline.length) warnOnTransformedMirrorSides(chartSpec, options.onWarn);

  // Height-dependent responsive state (strategy, watermark, note reserve) is
  // resolved per height by the caller, so a faceted figure that grows to fit
  // its panels re-solves it at the grown height.

  // How much chrome the container can afford: a tile drops its grid, then its
  // axes, and caps x tick labels at compact widths. Explicit axis config wins.
  const economy = resolveChromeEconomy(options.width, options.height);

  // Capture explicitness BEFORE applying any overrides.
  chartSpec = { ...chartSpec, userExplicit: collectUserExplicit(rawSpec, bp) };

  let annotationsInline = false;
  if (bp) {
    const applied = applyBreakpointOverride(chartSpec, bp, rawSpec, options);
    chartSpec = applied.chartSpec;
    annotationsInline = applied.annotationsInline;
    if (applied.watermark !== undefined) watermark = applied.watermark;
  }

  chartSpec = applySparklineLabelDefault(chartSpec);
  const placementErrors = validatePreparedLabelPlacement(chartSpec);
  if (placementErrors.length) {
    const origin = (spec as { [LEAF_ORIGIN]?: LeafOrigin })[LEAF_ORIGIN];
    const prefix =
      typeof bp?.labels === 'object' && bp.labels.placement !== undefined
        ? `${origin?.path ?? ''}/overrides/${breakpoint}`
        : (origin?.labels ?? '');
    throw invalidSpecError(
      placementErrors.map((error) => ({ ...error, path: prefix + error.path })),
    );
  }
  const resolvedAnimation = resolveChartAnimation(rawSpec, bp, chartSpec);
  const crosshair = resolveCrosshair(rawSpec, bp, chartSpec);

  // Watermark default-off in sparkline mode unless user-explicit.
  if (
    chartSpec.display === 'sparkline' &&
    options.watermark === undefined &&
    !chartSpec.userExplicit.watermark
  ) {
    watermark = false;
    chartSpec = { ...chartSpec, watermark: false };
  }

  const baseWatermark = watermark;
  const watermarkAt = watermarkResolver(baseWatermark, chartSpec, options);
  watermark = watermarkAt(options.height);
  if (!watermark && baseWatermark) chartSpec = { ...chartSpec, watermark: false };

  return {
    expandedSpec: expanded,
    panelRanks,
    rawSpec,
    options,
    chartSpec,
    breakpoint,
    economy,
    annotationsInline,
    watermark,
    watermarkAt,
    resolvedAnimation,
    crosshair,
  };
}
