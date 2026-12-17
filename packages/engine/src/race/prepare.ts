import {
  type CompileOptions,
  type CompileWarning,
  computeFieldFormatContext,
} from '@opendata-ai/openchart-core';
import { emitSpecWarnings, type WarnSink } from '../compile/spec-sugar';
import {
  checkThemeSources,
  OPTION_THEME_PATH,
  resolveCompileTheme,
  THEME_ISSUE_CODE,
} from '../compile/theme-sources';
import { checkRace } from '../compiler/authored';
import { compileKind } from '../compiler/kind';
import { localeWarnings } from '../compiler/validation/locale';
import { validateRaceSpec } from '../compiler/validation/race';
import { resolveFieldFormatter } from '../format/field-format';
import { resolvePlayback } from '../playback/options';
import { assignRaceColors, resolveRaceColors } from './colors';
import { buildRaceMatrix } from './matrix';
import { normalizeRaceSpec } from './normalize';
import { formatPeriodLabels } from './period-labels';
import { createRaceTimeline } from './timeline';
import type { NormalizedRaceSpec, RaceModel, ResolvedRaceOptions } from './types';

type RaceWarningSink = (warning: CompileWarning) => void;
const warningAdapters = new WeakMap<RaceWarningSink, WarnSink>();

/** Wrap an advisory race diagnostic for compile warning consumers. */
export function raceSpecWarning(message: string): CompileWarning {
  return { code: 'RACE_SPEC_WARNING', message };
}

function createRaceWarn(warnings: string[], onWarn?: RaceWarningSink): WarnSink {
  let adapter = onWarn && warningAdapters.get(onWarn);
  if (onWarn && !adapter) {
    adapter = (message) => onWarn(raceSpecWarning(message));
    warningAdapters.set(onWarn, adapter);
  }
  emitSpecWarnings(warnings, adapter);
  return (message) => {
    warnings.push(message);
    emitSpecWarnings([message], adapter);
  };
}

function resolveDurationMs(race: ResolvedRaceOptions, periodCount: number): number {
  const timing = { duration: race.duration, step: race.step };
  return resolvePlayback(timing, periodCount, race.stepBlock ?? 'race').durationMs;
}

function authoredWatermark(spec: unknown, normalized: boolean): boolean | undefined {
  return typeof spec === 'object' &&
    spec !== null &&
    'watermark' in spec &&
    spec.watermark !== undefined
    ? normalized
    : undefined;
}

/**
 * Format checked theme-source issues as the warning-channel text `layoutRace` sends without
 * `onDiagnostic`, one per path. The option locale is left to the locale warning.
 */
function themeIssueMessages(issues: ReturnType<typeof checkThemeSources>['issues']): string[] {
  const messages = new Map<string, string>();
  for (const { path, message, suggestion } of issues) {
    if (path === `${OPTION_THEME_PATH}/locale` || messages.has(path)) continue;
    messages.set(path, `Ignored theme override at ${path}: ${message} ${suggestion}`);
  }
  return [...messages.values()];
}

const preparedInputs = new WeakMap<
  RaceModel,
  { options: string; columns: unknown[][]; warnings: string[] }
>();

function preparationInputs({ data, encoding, race, labels }: NormalizedRaceSpec) {
  const { duration, step, swap, top, gaps, rescale, period } = race;
  const { time, key, value, label, color } = encoding;
  const colorValue = color && 'value' in color ? color.value : undefined;
  const colorField = color && 'field' in color ? color.field : undefined;
  const options = JSON.stringify([
    time.field,
    time.type,
    time.sort,
    time.format,
    key.field,
    value.field,
    value.format,
    label?.field,
    colorValue,
    colorField,
    duration,
    step,
    swap,
    top,
    gaps,
    typeof rescale === 'object' ? rescale.min : rescale,
    period === false ? false : period.format,
    labels?.format,
  ]);
  const fields = new Set([time.field, key.field, value.field]);
  if (label) fields.add(label.field);
  if (colorField !== undefined) fields.add(colorField);
  // Snapshot the inputs so an in-place edit of the caller's data still rebuilds.
  const columns = [...fields].map((field) =>
    data.map((row) => {
      const value = row[field];
      if (value instanceof Date) return new Date(value.getTime());
      if (typeof value === 'object' && value !== null) return {};
      return value;
    }),
  );
  return { options, columns, warnings: [] as string[] };
}

function sameInputs(
  a: ReturnType<typeof preparationInputs>,
  b: ReturnType<typeof preparationInputs>,
) {
  return (
    a.options === b.options &&
    a.columns.every(
      (column, i) =>
        column.length === b.columns[i]?.length &&
        column.every((value, row) => {
          const previous = b.columns[i][row];
          return value instanceof Date && previous instanceof Date
            ? Object.is(value.getTime(), previous.getTime())
            : Object.is(value, previous);
        }),
    )
  );
}

function prepareRanking(
  { data, encoding, race, labels }: NormalizedRaceSpec,
  warn: WarnSink,
  locale: string,
) {
  const matrix = buildRaceMatrix(data, encoding, race.gaps, warn);
  const periodCount = matrix.periods.length;
  const durationMs = resolveDurationMs(race, periodCount);
  const timeline = createRaceTimeline(matrix, {
    top: race.top,
    swapPeriods: (race.swap / durationMs) * (periodCount - 1),
    samplesPerPeriod: 24,
    rescale: race.rescale,
  });
  if (race.top > timeline.top) {
    warn(
      `race.top is ${race.top} but the data has ${timeline.top} distinct keys. Showing at most ${timeline.top}.`,
    );
  }

  const periodFormat = race.period === false ? undefined : race.period.format;
  const periodLabels = formatPeriodLabels(
    matrix.periods,
    {
      ...encoding.time,
      format: periodFormat ?? encoding.time.format,
    },
    locale,
  );
  function* values() {
    for (const series of matrix.values) yield* series;
  }
  const formatValue = resolveFieldFormatter({
    context: { ...computeFieldFormatContext(values()), locale },
    surfaceFormat: labels?.format,
    channelFormat: encoding.value.format,
  });
  return { matrix, timeline, periodLabels, formatValue };
}

const RACE_KIND = {
  check: checkRace,
  type: 'race',
  validate: validateRaceSpec,
  normalize: normalizeRaceSpec,
};

/**
 * Validate and prepare the size-independent race model, including its resolved formatting locale
 * and the frame colors of its theme scope (`theme`, `hostTheme` and `darkMode`).
 * Invalid option theme and host leaves are dropped and reported once to `onWarn` with code
 * `theme.invalid-override`, after preparation succeeds. `layoutRace` reports the issues of the
 * sources it receives on its own, with its viewport.
 * @throws {Error} Aggregated spec validation errors or a non-race spec.
 * @throws {RaceDataError} Duplicate rows, too few periods, or no finite values.
 * @throws {RangeError} The step multiplied by the period intervals overflows.
 */
export function prepareRace(
  spec: unknown,
  options: Pick<CompileOptions, 'theme' | 'hostTheme' | 'darkMode'> & {
    onWarn?: (w: CompileWarning) => void;
    previousModel?: RaceModel;
  },
): RaceModel {
  const { spec: normalized, warnings } = compileKind(
    spec,
    RACE_KIND,
    'prepareRace received a non-race spec. Set type to "race" or use the matching compiler.',
  );

  warnings.push(
    ...localeWarnings(normalized.locale ?? options.theme?.locale ?? normalized.theme?.locale),
  );
  const warn = createRaceWarn(warnings, options.onWarn);
  const { encoding, race } = normalized;
  // Same checked scope as layoutRace. Preparation has no viewport, so it reports to onWarn only.
  const sources = checkThemeSources(options);
  const preparedTheme = resolveCompileTheme(
    normalized.theme,
    { theme: sources.theme, hostTheme: sources.hostTheme, darkMode: options.darkMode },
    normalized.locale,
  );
  const themeWarnings = themeIssueMessages(sources.issues);
  const { locale } = preparedTheme;
  const inputs = preparationInputs(normalized);
  inputs.options += locale;
  const { previousModel } = options;
  const previousInputs = previousModel && preparedInputs.get(previousModel);
  const reusable = previousInputs && sameInputs(inputs, previousInputs) ? previousModel : undefined;
  const { matrix, timeline, periodLabels, formatValue } =
    reusable ??
    prepareRanking(
      normalized,
      (message) => {
        inputs.warnings.push(message);
        warn(message);
      },
      locale,
    );
  if (reusable && previousInputs) {
    inputs.warnings = previousInputs.warnings;
    for (const message of inputs.warnings) warn(message);
  }
  const palette = preparedTheme.colors.categorical;
  const colorAssignment =
    reusable?.colorAssignment ??
    assignRaceColors(matrix, timeline, encoding.color, encoding.key.field, previousModel);
  const frameColors = resolveRaceColors(colorAssignment.slotsFor(palette.length), palette);

  const model: RaceModel = {
    locale,
    spec: normalized,
    specWatermark: authoredWatermark(spec, normalized.watermark),
    matrix,
    timeline,
    colorAssignment,
    frameColors,
    periodLabels,
    formatValue,
    playback: {
      durationMs: resolveDurationMs(race, timeline.periodCount),
      holdEndMs: race.holdEnd,
      loop: race.loop,
      autoplay: race.autoplay,
      controls: race.controls,
    },
    warnings,
  };
  preparedInputs.set(model, inputs);
  if (typeof options.onWarn === 'function') {
    for (const message of themeWarnings) options.onWarn({ code: THEME_ISSUE_CODE, message });
  }
  return model;
}
