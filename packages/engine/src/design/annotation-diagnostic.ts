/** Explain missing annotations in terms of the authored values and the chart's axes. */
import type {
  Annotation,
  ChartLayout,
  ChartSpec,
  DesignDiagnostic,
} from '@opendata-ai/openchart-core';
import { activeAnnotationSource } from '@opendata-ai/openchart-core/internal';
import { referenceValue } from '../layout/reference-extent';

function unplacedReason(annotation: Annotation | undefined, spec: ChartSpec, layout: ChartLayout) {
  const missing = "its position is not on the chart's axes.";
  if (annotation?.type !== 'refline') return missing;
  const axis = annotation.y !== undefined ? 'y' : 'x';
  const value = annotation[axis];
  const invert = axis === 'x' ? layout.xInvert : layout.yInvert;
  if (!invert?.scaleType && !layout.facet) return missing;
  const channel = spec.encoding[axis];
  const type =
    invert?.scaleType ??
    channel?.scale?.type ??
    (channel?.type === 'temporal'
      ? 'time'
      : channel?.type === 'quantitative'
        ? 'linear'
        : undefined);
  if (value === undefined || !type || referenceValue(value, type) === undefined) return missing;

  const reason = `${value} is outside the ${axis} axis domain`;
  if (!invert?.scaleType) return `${reason}.`;
  const bounds = [invert.topData, invert.bottomData].map((n) =>
    type === 'time' || type === 'utc' ? new Date(n).toISOString() : Number(n.toPrecision(15)),
  );
  return `${reason} (${bounds.join(' to ')}).`;
}

/** Report annotations whose anchors could not resolve, preserving their source indices. */
export function unplacedAnnotationDiagnostics(
  spec: ChartSpec,
  layout: ChartLayout,
): DesignDiagnostic[] {
  const { annotations, path } = activeAnnotationSource(spec, layout.dimensions.width);
  return layout.unplacedAnnotations.map((index) => {
    const annotation = annotations[index];
    const text = annotation?.type === 'text' ? annotation.text : annotation?.label;
    const quote = text ? ` ("${text.slice(0, 40)}${text.length > 40 ? '…' : ''}")` : '';
    return {
      code: 'annotations.unplaced',
      path: `${path}/${index}`,
      severity: 'warning',
      status: 'failed',
      origin: 'author',
      viewport: layout.dimensions,
      message: `Annotation ${index + 1}${quote} is not drawn: ${unplacedReason(annotation, spec, layout)}`,
    };
  });
}
