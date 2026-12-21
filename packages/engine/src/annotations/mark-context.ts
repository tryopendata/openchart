/** Collect visible series geometry once for all callouts in a plot or facet. */
import type { Mark, MarkType, Point } from '@opendata-ai/openchart-core';
import { flattenLinePath } from '../geo/line-geometry';

/** Pixel coordinates and the solid ink available for a callout marker. */
export interface SeriesPath {
  points: readonly Point[];
  color: string;
}

/** A gradient has no single fill color. Its outline can still identify the series. */
export function annotationSeriesPaths(
  marks: readonly Mark[],
  type: MarkType,
  clipped = false,
): SeriesPath[] {
  const paths: SeriesPath[] = [];
  // A scatter trendline cannot supply point ink. An area also emits its
  // outline as a line mark, so only the chart's primary geometry qualifies.
  if (type !== 'line' && type !== 'area') return paths;
  for (const mark of marks) {
    if (type === 'line' && mark.type === 'line') {
      // Sequence placement has already clipped each visible run. In ordinary
      // charts the path preserves breaks and the chosen interpolation.
      const runs = clipped ? [mark.points] : flattenLinePath(mark.path);
      for (const points of runs) paths.push({ points, color: mark.stroke });
    }
    if (type === 'area' && mark.type === 'area') {
      const color = typeof mark.fill === 'string' ? mark.fill : mark.stroke;
      if (color) for (const points of flattenLinePath(mark.topPath)) paths.push({ points, color });
    }
  }
  return paths;
}
