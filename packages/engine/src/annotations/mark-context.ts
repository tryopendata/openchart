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
  // linesFromAreas draws the top edge with the area's own point array.
  // Two independent series with coincident data still count separately.
  const outlines = new Set(marks.flatMap((mark) => (mark.type === 'area' ? [mark.topPoints] : [])));
  for (const mark of marks) {
    if (mark.type === 'line' && !outlines.has(mark.points))
      paths.push({ points: mark.points, color: mark.stroke });
    if (mark.type === 'area') {
      const color = typeof mark.fill === 'string' ? mark.fill : mark.stroke;
      if (color) paths.push({ points: mark.topPoints, color });
    }
  }
  return paths;
}
