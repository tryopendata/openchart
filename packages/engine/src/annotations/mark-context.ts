/** Collect visible series geometry once for all callouts in a plot or facet. */
import type { Mark, MarkType, Point } from '@opendata-ai/openchart-core';

/** Pixel coordinates and the solid ink available for a callout marker. */
export interface SeriesPath {
  points: readonly Point[];
  color: string;
}

/** A gradient has no single fill color. Its outline can still identify the series. */
export function annotationSeriesPaths(marks: readonly Mark[], type: MarkType): SeriesPath[] {
  const paths: SeriesPath[] = [];
  // A scatter trendline cannot supply point ink. An area also emits its
  // outline as a line mark, so only the chart's primary geometry qualifies.
  if (type !== 'line' && type !== 'area') return paths;
  for (const mark of marks) {
    if (type === 'line' && mark.type === 'line')
      paths.push({ points: mark.points, color: mark.stroke });
    if (type === 'area' && mark.type === 'area') {
      const color = typeof mark.fill === 'string' ? mark.fill : mark.stroke;
      if (color) paths.push({ points: mark.topPoints, color });
    }
  }
  return paths;
}
