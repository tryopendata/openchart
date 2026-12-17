import {
  type CompileOptions,
  computeChrome,
  estimateTextWidth,
  type MeasureTextFn,
  type RaceLayout,
  type RaceMarkDef,
} from '@opendata-ai/openchart-core';
import { resolveHeadlessPaint } from '../compile/headless-paint';
import { emitSpecWarnings } from '../compile/spec-sugar';
import { reportThemeSources, resolveCompileTheme } from '../compile/theme-sources';
import { raceA11y } from './a11y';
import { resolveRaceColors } from './colors';
import { truncateRaceLabel } from './layout-bar';
import { layoutForRaceMark } from './marks';
import { raceSpecWarning } from './prepare';
import type { RaceModel } from './types';

function raceLayoutBase(
  model: RaceModel,
  options: CompileOptions,
  measureText: MeasureTextFn,
): Omit<RaceLayout, 'mark' | 'static'> {
  const { width, height } = options;
  const { spec } = model;
  const watermark = model.specWatermark ?? options.watermark ?? true;
  const theme = resolveCompileTheme(spec.theme, options, spec.locale);
  const chrome = computeChrome(
    spec.chrome,
    theme,
    width,
    options.measureText,
    'full',
    undefined,
    watermark,
  );
  const { padding } = theme.spacing;
  const bottomPadding = model.playback.controls ? Math.max(8, padding) : padding;
  const area = {
    x: padding,
    y: padding + chrome.topHeight,
    width: Math.max(0, width - 2 * padding),
    height: Math.max(0, height - padding - bottomPadding - chrome.topHeight - chrome.bottomHeight),
  };
  const { body } = theme.fonts.sizes;
  const { normal } = theme.fonts.weights;
  const labelBudget = area.width * 0.4;
  const measureWidth = (text: string, size: number, weight?: number) =>
    measureText(text, size, weight).width;
  const labels = model.matrix.labels.map((label) =>
    truncateRaceLabel(label, labelBudget, body, normal, measureWidth),
  );
  return {
    width,
    height,
    chrome,
    theme,
    a11y: raceA11y(model),
    watermark,
    periods: [...model.periodLabels],
    colors: resolveRaceColors(
      model.colorAssignment.slotsFor(theme.colors.categorical.length),
      theme.colors.categorical,
    ),
    labels,
    measureText: options.measureText,
    playback: { ...model.playback },
    warnings: model.warnings.map(raceSpecWarning),
    area,
  };
}

/**
 * Resolve the race layout for the requested size and theme. An explicit mark overrides the spec's.
 * @throws {Error} The selected mark is unregistered.
 */
export function layoutRace(
  model: RaceModel,
  options: CompileOptions & { mark?: RaceMarkDef },
): RaceLayout {
  return reportThemeSources(
    options,
    (checked) =>
      // The model's spec theme resolved in preparation; the option theme resolves per layout.
      layoutCheckedRace(model, resolveHeadlessPaint({ theme: model.spec.theme }, checked).options),
    (layout) => ({
      width: layout.width,
      height: layout.height,
    }),
  );
}

function layoutCheckedRace(
  model: RaceModel,
  options: CompileOptions & { mark?: RaceMarkDef },
): RaceLayout {
  const measureText =
    options.measureText ??
    ((text: string, fontSize: number, fontWeight?: number) => ({
      width: estimateTextWidth(text, fontSize, fontWeight),
      height: fontSize,
    }));
  const base = raceLayoutBase(model, options, measureText);
  if (base.theme.locale !== model.locale) {
    const message = `Race layout locale ${base.theme.locale} differs from prepared model locale ${model.locale}; prepare the model with the same theme.`;
    base.warnings = [...(base.warnings ?? []), raceSpecWarning(message)];
    emitSpecWarnings([message], options.onWarn);
  }
  return layoutForRaceMark(model, base, options.mark ?? model.spec.mark, measureText);
}
