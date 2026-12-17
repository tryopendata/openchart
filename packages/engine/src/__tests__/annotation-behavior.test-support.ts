/** Compiles a line chart through compileChart and returns its resolved annotations, for the annotation behavior suites. */

import type {
  Annotation,
  ChartLayout,
  ChartSpec,
  ResolvedAnnotation,
} from '@opendata-ai/openchart-core';
import { compileChart } from '../compile';

// --- helpers ---------------------------------------------------------------

export const SERIES = [
  { m: 'Jan', v: 10 },
  { m: 'Feb', v: 50 },
  { m: 'Mar', v: 30 },
  { m: 'Apr', v: 42 },
];

export type Ann = Annotation;

/** Compile a line chart carrying `annotations`, and hand back the resolved ones. */
export function annotationsFor(
  annotations: Ann[],
  width = 800,
  height = 460,
): ResolvedAnnotation[] {
  const layout: ChartLayout = compileChart(
    {
      mark: 'line',
      data: SERIES,
      encoding: {
        x: { field: 'm', type: 'ordinal' },
        y: { field: 'v', type: 'quantitative', scale: { zero: true } },
      },
      annotations,
    } as ChartSpec,
    { width, height },
  );
  return layout.annotations ?? [];
}

export const first = (annotations: Ann[]) => annotationsFor(annotations)[0];

export function overlaps(a: { x: number; y: number; width: number; height: number }, b: typeof a) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
