/**
 * Chart playback compile: matrix, frozen frame, base layout and the per-frame functions for
 * point, circle, lollipop and bar charts with `encoding.time`.
 */
import type {
  ChartInput,
  ChartSpec,
  CompileOptions,
  Encoding,
  EncodingChannel,
  Mark,
} from '@opendata-ai/openchart-core';
import { createFrameDrawer, createFrameMarks } from '../charts/scatter/playback-frames';
import { resolveHeadlessPaint } from '../compile/headless-paint';
import type { InternalCompileOptions } from '../compile/internal-options';
import { prepareCheckedChart } from '../compile/prepare';
import { reportThemeSources } from '../compile/theme-sources';
import { advise, WARNINGS, type WarningScope, warningScope } from '../compile/warnings';
import { assertChartInput } from '../compiler/chart-kind';
import { computeTooltipDescriptors } from '../tooltips/compute';
import {
  type PlaybackIdentity,
  playbackChannels,
  playbackIdentity,
  playbackStaticFields,
  playbackTestedFields,
} from './channels';
import type { ChartPlayback, FrameMark, ObservedValues } from './chart-types';
import { collectPlaybackWarnings } from './chart-warnings';
import { createFrameSampler, type FrameSampler } from './frame-sampler';
import { freezeChartFrame, specMarkType } from './freeze';
import { type PlaybackChannel, type PlaybackMatrix, pivotPlaybackMatrix } from './matrix';
import { resolvePlayback } from './options';
import { createOverlaysAt } from './overlay-plan';
import { paintOrder } from './overlays';
import { formatPeriodLabels } from './period-labels';
import type { PlaybackTimeEncoding, PlaybackTimeType } from './periods';
import { type TestedCategories, testedCategories } from './tested-categories';
import { hasTimeEncoding } from './time-spec';
import { createTrailsAt, resolveTrailKeys } from './trails';

/**
 * @throws {Error} When the spec names no identity. Validation rejects such specs before
 * this runs, so reaching it means a validation rule is missing.
 */
function requireIdentity(identity: PlaybackIdentity | undefined, spec: ChartSpec) {
  if (identity) return identity;
  throw new Error(
    `Playback found no identity for '${specMarkType(spec)}' marks: points, circles and lollipops need encoding.key, bars an x/y category. Time validation should have rejected this spec.`,
  );
}

/** Keys drawn in any period, largest maximum size first so small marks draw on top. */
function baseKeyOrder(matrix: PlaybackMatrix, sampler: FrameSampler): number[] {
  const drawn = matrix.keys.map((_, index) => index).filter(sampler.everPresent);
  const sizes = matrix.values.size;
  if (!sizes) return drawn;
  const largest = (index: number) =>
    sizes[index].reduce((max, value) => (value > max ? value : max), -Infinity);
  return drawn.sort((a, b) => largest(b) - largest(a) || a - b);
}

function observedValues(
  matrix: PlaybackMatrix,
  channels: PlaybackChannel[],
  formatters: Record<string, (value: number) => string>,
  keyIndex: number,
  period: number,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [field, value] of Object.entries(matrix.statics[keyIndex])) {
    values[field] = String(value);
  }
  for (const { name, field } of channels) {
    const value = matrix.values[name][keyIndex][period];
    if (Number.isFinite(value)) values[field] = formatters[field](value);
  }
  return values;
}

/** A time spec's transformed rows pivoted into the observed (not yet gap-filled) matrix. */
interface PivotedSpec {
  /** The expanded spec with effective types and category ranks. */
  source: ChartSpec;
  warnings: WarningScope;
  identity: string;
  time: EncodingChannel & PlaybackTimeEncoding;
  channels: PlaybackChannel[];
  observed: PlaybackMatrix;
  /** Categories a conditional size tests, per key and period. */
  tested?: TestedCategories;
  /** What the marks are called in messages and the live-region summary. */
  noun: 'bars' | 'points';
}

/**
 * Transform the already-checked spec's rows, then pivot them with no gap filling.
 *
 * @throws {PlaybackDataError} DUPLICATE_KEY_PERIOD when two rows share a key and period.
 */
function pivotSpecRows(
  spec: ChartInput,
  options: InternalCompileOptions,
  warn: WarningScope,
): PivotedSpec {
  const prepared = prepareCheckedChart(spec, { ...options, [WARNINGS]: warn });
  // The matrix drops sort-only fields. Keep the order ranked on all transformed rows.
  const source = { ...prepared.expandedSpec, encoding: prepared.chartSpec.encoding } as ChartSpec;
  const markType = specMarkType(source);
  const encoding = source.encoding as Encoding & { time: EncodingChannel };
  const time = { ...encoding.time, type: encoding.time.type as PlaybackTimeType };
  const identity = requireIdentity(
    playbackIdentity(markType, encoding, prepared.chartSpec.data),
    source,
  );
  const channels = playbackChannels(markType, encoding, prepared.chartSpec.data);
  const staticFields = playbackStaticFields(encoding, channels);
  const noun = markType === 'bar' ? 'bars' : 'points';
  const warnings = prepared.options[WARNINGS] ?? warn;
  const observed = pivotPlaybackMatrix(
    identity.rows,
    { identity: identity.field, time, channels, staticFields, noun },
    'drop',
    warnings,
  );
  const tested = testedCategories(
    identity.rows,
    playbackTestedFields(encoding, channels),
    { identity: identity.field, time },
    observed,
  );
  return { source, identity: identity.field, time, channels, observed, tested, noun, warnings };
}

/** A compiled playback plus each frame's marks and overlays in paint order. */
export interface PaintedChartPlayback {
  playback: ChartPlayback;
  /** Overlays behind, then marks, then overlays above, at `t`; what static output draws. */
  frameMarksAt(t: number): FrameMark[];
}

/**
 * Validate a time spec, pivot its rows into the playback matrix, freeze the frame and
 * return the base layout plus `marksAt`, `overlaysAt`, `trailsAt`, `observedAt` and
 * `describe`. Frames call the registered chart renderer with the frozen scales, plot area
 * and label plan; no frame compiles. Warnings (RFC 2.7) go to `warnings` and to
 * `options.onWarn`.
 *
 * @throws The validation error `compileChart` throws for an invalid spec, or an Error for a
 *   spec without `encoding.time`.
 * @throws {PlaybackDataError} DUPLICATE_KEY_PERIOD when two rows share a key and period.
 * @throws {RangeError} When `playback.step` overflows over the period count.
 */
export function compileChartPlayback(spec: ChartInput, options: CompileOptions): ChartPlayback {
  assertChartInput(spec);
  if (!hasTimeEncoding(spec))
    throw new Error(
      'compileChartPlayback needs a chart with encoding.time. Use compileChart instead.',
    );
  return reportThemeSources(
    options,
    (checked) => {
      const painted = resolveHeadlessPaint(spec, checked, { rampsByDefault: true });
      // Fixes target the document as authored, before paint resolution.
      return compilePaintedChartPlayback(painted.spec, { ...painted.options, authoredSpec: spec })
        .playback;
    },
    (playback) => playback.base.dimensions,
  );
}

/**
 * `compileChartPlayback`, also returning `frameMarksAt` so the static compile orders its
 * marks the way the base layout does. The caller has already checked the authored input.
 *
 * @throws The errors `compileChartPlayback` throws.
 */
export function compilePaintedChartPlayback(
  spec: ChartInput,
  options: InternalCompileOptions,
): PaintedChartPlayback {
  const warnings: string[] = [];
  const warn = warningScope(options.onWarn, warnings);
  const pivot = pivotSpecRows(spec, options, warn);
  const { source, channels, observed } = pivot;
  const timing = resolvePlayback(source.playback, observed.periods.length);
  const sampler = createFrameSampler(observed, channels, timing.gaps);
  const { matrix } = sampler;
  // Read the authored value sort before preparation replaces it with a category list.
  collectPlaybackWarnings({ matrix, channels, timing, time: pivot.time, spec }, pivot.warnings);

  const frame = freezeChartFrame(source, { ...options, [WARNINGS]: warn }, matrix);
  const draw = createFrameDrawer(frame, frame.layout.dimensions.width, options.measureText);
  const order = baseKeyOrder(matrix, sampler);
  const { marksAt, fixedMarksAt } = createFrameMarks(draw, sampler, order, {
    identity: pivot.identity,
    channelFields: channels.map(({ field }) => field),
    tested: pivot.tested,
  });
  const finalPeriod = matrix.periods.length - 1;
  const periodLabels = formatPeriodLabels(matrix.periods, pivot.time);
  const overlaysFor = createOverlaysAt({
    source,
    frame,
    timing,
    sampler,
    order,
    time: pivot.time,
    measureText: options.measureText,
    marksAt,
  });
  const fixedMarks = fixedMarksAt(finalPeriod);
  const frameMarksAt = (t: number) => paintOrder(overlaysFor(t), [...marksAt(t), ...fixedMarks]);
  const finalMarks = marksAt(finalPeriod);
  const baseMarks: Mark[] = frameMarksAt(finalPeriod).map(({ mark }) => mark);
  const trailKeys = source.playback?.trails
    ? resolveTrailKeys(source.playback.trails, matrix.keys, (message) =>
        advise(warn, 'many-trails', '/playback/trails', message),
      )
    : [];
  const keyIndexes = new Map(matrix.keys.map((key, index) => [key, index]));

  const observedAt = (key: string, t: number): ObservedValues | null => {
    const keyIndex = keyIndexes.get(key);
    if (keyIndex === undefined || matrix.periods.length === 0) return null;
    const period = sampler.nearestPeriod(t);
    if (!sampler.isPresent(keyIndex, period)) return null;
    return {
      periodLabel: periodLabels[period],
      filled: !sampler.isObserved(keyIndex, period),
      values: observedValues(matrix, channels, frame.formatters, keyIndex, period),
    };
  };

  const describe = (t: number): string => {
    if (matrix.periods.length === 0) return 'No periods to play.';
    const period = sampler.reachedPeriod(t);
    const shown = order.filter((keyIndex) => sampler.isPresent(keyIndex, period)).length;
    return `${periodLabels[period]}: ${shown} of ${order.length} ${pivot.noun} shown.`;
  };

  const playback: ChartPlayback = {
    frame,
    base: {
      ...frame.layout,
      marks: baseMarks,
      tooltipDescriptors: computeTooltipDescriptors(frame.spec, baseMarks),
    },
    periods: matrix.periods,
    periodLabels,
    timing,
    keys: finalMarks.map(({ key }) => key),
    warnings,
    marksAt,
    overlaysAt: (t) => {
      const { behind, above } = overlaysFor(t);
      return [...behind, ...above];
    },
    trailsAt: createTrailsAt(matrix, frame, trailKeys),
    observedAt,
    describe,
  };
  return { playback, frameMarksAt };
}
