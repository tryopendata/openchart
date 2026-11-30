import type { ChartLayout, ChartSpec, DesignDiagnostic } from '@opendata-ai/openchart-core';

/** Report annotations whose anchors could not resolve, preserving their source indices. */
export function unplacedAnnotationDiagnostics(
  spec: ChartSpec,
  layout: ChartLayout,
): DesignDiagnostic[] {
  return layout.unplacedAnnotations.map((index) => {
    const annotation = spec.annotations?.[index];
    const text = annotation?.type === 'text' ? annotation.text : annotation?.label;
    const quote = text ? ` ("${text.slice(0, 40)}${text.length > 40 ? '…' : ''}")` : '';
    return {
      code: 'annotations.unplaced',
      path: `/annotations/${index}`,
      severity: 'warning',
      status: 'failed',
      origin: 'author',
      viewport: layout.dimensions,
      message: `Annotation ${index + 1}${quote} is not drawn: its position is not on the chart's axes.`,
    };
  });
}
