/** Render a single prepared destination in a browser-free, isolated SVG tree. */
import {
  isLayerSpec,
  type SequenceDiagnostic,
  type SequenceResult,
} from '@opendata-ai/openchart-core';
import { draftLayerTheme } from '@opendata-ai/openchart-engine/internal';
import {
  readStaticPrecision,
  StaticIdError,
  type StaticRenderOptions,
  staticRenderContext,
} from '../static-common';
import { staticFactory } from '../static-dom';
import { resolveStaticPaint } from '../static-paint';
import { renderStaticChartParts, staticCompileOptions } from '../static-render';
import { companionIssues, paintDiagnostics, prepareSequenceScene } from './preflight';

function invalidOption(path: string, suggestion: string): SequenceResult<never> {
  return {
    ok: false,
    diagnostics: [
      { code: 'invalid-option', path, message: `Invalid value for ${path}.`, suggestion },
    ],
  };
}

function isObject(input: unknown): boolean {
  return typeof input === 'object' && input !== null && !Array.isArray(input);
}

function validateStaticOptions(options: StaticRenderOptions): SequenceResult<number | null> {
  if (!isObject(options)) return invalidOption('options', 'Supply a static render options object.');
  const { width, height, renderer, darkMode, measureText, watermark, idPrefix, precision } =
    options;
  if (width !== undefined && !(Number.isFinite(width) && width > 0))
    return invalidOption('options.width', 'Use a positive finite width in pixels.');
  if (height !== undefined && !(Number.isFinite(height) && height > 0))
    return invalidOption('options.height', 'Use a positive finite height in pixels.');
  if (renderer !== undefined && !['auto', 'svg', 'canvas'].includes(renderer))
    return invalidOption('options.renderer', 'Choose svg or auto.');
  if (darkMode !== undefined && !['auto', 'force', 'off'].includes(darkMode))
    return invalidOption('options.darkMode', 'Choose auto, force or off.');
  if (measureText !== undefined && typeof measureText !== 'function')
    return invalidOption('options.measureText', 'Supply a text measurement function.');
  if (watermark !== undefined && typeof watermark !== 'boolean')
    return invalidOption('options.watermark', 'Use true or false.');
  if (options.onDiagnostic !== undefined && typeof options.onDiagnostic !== 'function')
    return invalidOption('options.onDiagnostic', 'Supply a diagnostic callback.');
  if (options.onWarn !== undefined && typeof options.onWarn !== 'function')
    return invalidOption('options.onWarn', 'Supply a warning callback.');
  // Theme sources use the same per-leaf fallback and diagnostics as static charts.
  // Resolving an unchecked patch here would bypass that compiler contract.
  if (idPrefix !== undefined && typeof idPrefix !== 'string')
    return invalidOption('options.idPrefix', 'Supply an XML-safe string.');
  let path = 'options.idPrefix';
  try {
    readStaticPrecision({ idPrefix });
    path = 'options.precision';
    return { ok: true, value: readStaticPrecision({ precision }), warnings: [] };
  } catch (cause) {
    if (!(cause instanceof Error)) throw cause;
    return invalidOption(path, cause.message);
  }
}

/**
 * The theme a base chart's annotations paint in, as the live mount reads it: a
 * layer's own theme, else its first leaf's. A malformed base reads no theme and
 * reaches compilation for its normal diagnostic.
 */
function chartTheme(base: unknown): unknown {
  if (!isObject(base)) return undefined;
  const spec = base as Record<string, unknown>;
  return isLayerSpec(spec) ? draftLayerTheme(spec) : spec.theme;
}

/** Render the named settled destination, including intro, without starting playback. */
export function renderSequenceStepSVG(
  base: unknown,
  sequence: unknown,
  id: string,
  options: StaticRenderOptions = {},
): SequenceResult<string> {
  try {
    const precision = validateStaticOptions(options);
    if (!precision.ok) return precision;
    const paint = resolveStaticPaint(base, options);
    // Only the companion's annotations can introduce additional paint. Resolve them
    // in the chart's scope without changing its authored annotations or ID seed.
    let companion = sequence;
    const missing = [...paint.unresolved];
    if (
      sequence &&
      typeof sequence === 'object' &&
      'annotations' in sequence &&
      Array.isArray(sequence.annotations)
    ) {
      const notes = resolveStaticPaint(
        { theme: chartTheme(base), annotations: sequence.annotations },
        options,
      );
      if (notes.spec.annotations !== sequence.annotations)
        companion = { ...sequence, annotations: notes.spec.annotations };
      missing.push(...companionIssues(notes.unresolved));
    }
    const plan = prepareSequenceScene(paint.spec, companion, staticCompileOptions(paint.options));
    if (!plan.ok) return plan;
    const destination = plan.value.resolveStep(id);
    if (!destination.ok) return destination;
    if (missing.length)
      return {
        ok: false,
        diagnostics: paintDiagnostics(missing, id),
      };
    const { layout, plotClip } = destination.value;
    const original = layout === plan.value.base.layout;
    const context = staticRenderContext(
      original ? base : [base, sequence, id],
      options,
      staticFactory,
      precision.value,
    );
    const svg = renderStaticChartParts(layout, options, context, original ? undefined : plotClip);
    return { ok: true, value: svg.serialize(), warnings: plan.warnings };
  } catch (cause) {
    const problem: SequenceDiagnostic = {
      code: 'export-failed',
      path: 'id',
      stepId: typeof id === 'string' ? id : undefined,
      message: 'Could not render a standalone SVG for this destination.',
      suggestion: 'Check that the chart and sequence are serializable and use built-in SVG marks.',
    };
    Object.defineProperty(problem, 'cause', {
      value: cause instanceof StaticIdError ? cause.cause : cause,
    });
    return { ok: false, diagnostics: [problem] };
  }
}
