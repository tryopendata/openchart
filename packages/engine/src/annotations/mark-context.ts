/** Collect visible series geometry once for all callouts in a plot or facet. */
import type { Mark, Point } from '@opendata-ai/openchart-core';

/** Pixel coordinates and the solid ink available for a callout marker. */
export interface SeriesPath {
  points: readonly Point[];
  color: string;
}

/** A gradient has no single fill color. Its outline can still identify the series. */
export function annotationSeriesPaths(marks: readonly Mark[]): SeriesPath[] {
  const paths: SeriesPath[] = [];
  // Each chart or facet is compiled before layers are combined. Area renderers
  // also emit a line for each top edge, even for a single ungrouped series.
  const areaPlot = marks.some((mark) => mark.type === 'area');
  for (const mark of marks) {
    if (mark.type === 'line' && !areaPlot) paths.push({ points: mark.points, color: mark.stroke });
    if (mark.type === 'area') {
      const color = typeof mark.fill === 'string' ? mark.fill : mark.stroke;
      if (color) paths.push({ points: mark.topPoints, color });
    }
  }
  return paths;
}
