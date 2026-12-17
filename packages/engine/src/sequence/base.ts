/** Resolve the source chart once, before any destination is allowed to change its view. */
import type {
  ChartSpec,
  CompileOptions,
  SequenceDiagnostic,
  SequenceResult,
} from '@opendata-ai/openchart-core';
import { compilePreparedChart } from '../compile/chart';
import { resolveHeadlessPaint } from '../compile/headless-paint';
import { prepareCheckedChart } from '../compile/prepare';
import { assertChartInput } from '../compiler/chart-kind';
import { collectSpecMarkOptionErrors, isSpecObject } from '../compiler/validation/collect';
import { failure, success } from './diagnostics';
import type { SequenceContext, SequenceTarget } from './types';

/** Prepare a single continuous SVG panel with a fixed categorical series field. */
export function prepareBase(
  base: unknown,
  options: CompileOptions = { width: 640, height: 420 },
): SequenceResult<SequenceContext> {
  if (
    !isSpecObject(options) ||
    ![options.width, options.height].every((n) => Number.isFinite(n) && n > 0)
  )
    return failure(
      'invalid-size',
      'options',
      'Sequence dimensions must be positive and finite.',
      'Provide a width and height in pixels.',
    );
  if (!isSpecObject(base))
    return failure('invalid-base', 'base', 'Expected a chart object.', 'Provide a ChartSpec.');
  const mark = isSpecObject(base.mark) ? base.mark.type : base.mark;
  if (mark !== 'line' || 'layer' in base || ('type' in base && base.type !== 'chart'))
    return failure(
      'unsupported-chart',
      'base.mark',
      'Only single-panel line charts support sequences.',
      'Use a line mark without layers.',
    );
  if (options.renderer === 'canvas')
    return failure(
      'unsupported-renderer',
      'options.renderer',
      'Sequences require SVG.',
      'Choose svg or auto.',
    );
  if (isSpecObject(base.encoding)) {
    for (const field of ['time', 'facet', 'row', 'column'])
      if (base.encoding[field] != null)
        return failure(
          'unsupported-channel',
          `base.encoding.${field}`,
          'A sequence requires one panel and one clock.',
          `Remove encoding.${field}.`,
        );
  }
  const warnings: SequenceDiagnostic[] = [];
  try {
    const invalid = collectSpecMarkOptionErrors(base);
    if (invalid.length)
      return {
        ok: false,
        diagnostics: invalid.map((e) => ({
          ...e,
          path: `base${e.path}`,
          suggestion: e.suggestion ?? 'Check the base mark.',
        })),
      };
    assertChartInput(base);
    const paint = resolveHeadlessPaint(base, options, { rampsByDefault: true });
    const prepared = prepareCheckedChart(paint.spec, {
      ...paint.options,
      renderer: options.renderer === 'svg' ? 'svg' : 'auto',
      onWarn: (message) =>
        warnings.push({
          code: 'chart-warning',
          path: 'base',
          message,
          suggestion: 'Check the chart settings.',
        }),
      frameCapture: {},
    });
    const { chartSpec } = prepared;
    const { x, y, color } = chartSpec.encoding;
    if (
      x?.type !== 'temporal' ||
      y?.type !== 'quantitative' ||
      !color ||
      !('field' in color) ||
      !color.field ||
      !['nominal', 'ordinal'].includes(color.type ?? '') ||
      !x.field ||
      !y.field
    )
      return failure(
        'unsupported-encoding',
        'base.encoding',
        'Expected temporal x, quantitative y and categorical color fields.',
        'Bind x to dates, y to numbers and color to a series field.',
      );
    const layout = compilePreparedChart(paint.spec, prepared.options, prepared);
    const xi = layout.xInvert,
      yi = layout.yInvert;
    if (
      !xi ||
      !yi ||
      (xi.scaleType !== 'time' && xi.scaleType !== 'utc') ||
      yi.scaleType !== 'linear'
    )
      return failure(
        'unsupported-scale',
        'base.encoding',
        'Sequences require time x and linear y scales.',
        'Choose a time scale and a linear scale.',
      );
    const rows = prepared.options.frameCapture?.renderSpec?.data;
    if (
      !rows?.length ||
      !layout.marks.length ||
      ![xi, yi].every((axis) => {
        const span = axis.bottomData - axis.topData;
        const range = Math.abs(axis.bottomPixel - axis.topPixel);
        return Number.isFinite(span) && span > 0 && Number.isFinite(range) && range > 0;
      })
    )
      return failure(
        'empty-chart',
        'base.data',
        'The base chart has no drawable extent.',
        'Provide finite observations on distinct dates.',
      );
    const fields = { x: x.field, y: y.field, color: color.field };
    if (layout.markRenderMode === 'canvas' || layout.youDrawIt || layout.seriesSearch)
      return failure(
        'unsupported-layout',
        'base',
        'This layout has a competing renderer or interactive overlay.',
        'Use a plain SVG line panel.',
      );
    const identities = new Map<string, unknown>();
    for (const row of rows) {
      const value = row[fields.color];
      const name = String(value);
      if (name === '__default__')
        return failure(
          'invalid-series',
          'base.encoding.color.field',
          'The series name "__default__" is reserved for ungrouped lines.',
          'Rename this category before preparing a sequence.',
        );
      if (
        !(
          typeof value === 'boolean' ||
          Number.isFinite(value) ||
          (typeof value === 'string' && value.trim())
        ) ||
        (identities.has(name) && identities.get(name) !== value)
      )
        return failure(
          'invalid-series',
          'base.encoding.color.field',
          'The color field needs distinct, nonempty series names.',
          'Use a string, finite number or boolean for every series and avoid names that stringify alike.',
        );
      identities.set(name, value);
    }
    const series = [...identities.keys()];
    const target: SequenceTarget = {
      id: null,
      series,
      domains: { x: [xi.topData, xi.bottomData], y: [yi.topData, yi.bottomData] },
      layout,
      annotations: chartSpec.annotations,
      drawMarks: layout.marks,
      plotClip: {
        x: Math.min(xi.topPixel, xi.bottomPixel),
        y: Math.min(yi.topPixel, yi.bottomPixel),
        width: Math.abs(xi.bottomPixel - xi.topPixel),
        height: Math.abs(yi.bottomPixel - yi.topPixel),
      },
    };
    const spec = paint.spec as unknown as ChartSpec;
    const motion = (spec.overrides?.[prepared.breakpoint]?.animation ?? spec.animation) !== false;
    return success(
      {
        spec,
        prepared,
        fields,
        base: target,
        capability: {
          series,
          domains: target.domains,
          annotationIds: chartSpec.annotations.flatMap((a) => (a.id ? [a.id] : [])),
          motion,
          xType: xi.scaleType,
          yType: 'linear',
        },
      },
      warnings,
    );
  } catch (cause) {
    return failure(
      'invalid-base',
      'base',
      cause instanceof Error ? cause.message : 'Could not compile the base chart.',
      'Correct the base chart before adding a sequence.',
      undefined,
      cause,
    );
  }
}
