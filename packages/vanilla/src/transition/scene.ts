import type { ChartLayout, Mark } from '@opendata-ai/openchart-core';
import type { GeometrySnapshot } from './types';

/** Sample only when requested. No spatial index or DOM measurement per frame. */
export function sampleLayout(layout: ChartLayout, snapshot?: GeometrySnapshot): ChartLayout {
  if (layout.facet && snapshot?.panels) {
    const panels = layout.facet.panels.map((panel) => ({
      ...panel,
      marks: sampleMarks(panel.marks, snapshot.panels?.get(panel.key)),
    }));
    return {
      ...layout,
      marks: panels.flatMap((panel) => panel.marks),
      facet: { ...layout.facet, panels },
    };
  }
  return snapshot?.size ? { ...layout, marks: sampleMarks(layout.marks, snapshot) } : layout;
}

function sampleMarks(marks: Mark[], snapshot?: GeometrySnapshot): Mark[] {
  if (!snapshot?.size) return marks;
  return marks.map((mark): Mark => {
    const geometry = mark.key ? snapshot.get(mark.key) : undefined;
    if (!geometry) return mark;
    if (
      ((mark.type === 'line' && geometry.type === 'line') ||
        (mark.type === 'area' && geometry.type === 'area')) &&
      geometry.points
    ) {
      const positions = new Map(
        (geometry.pointKeys ?? mark.pointKeys ?? []).map((key, index) => [
          key,
          geometry.points![index],
        ]),
      );
      return {
        ...mark,
        ...(mark.type === 'line'
          ? { points: geometry.points }
          : {
              topPoints: geometry.points,
              bottomPoints:
                geometry.type === 'area'
                  ? (geometry.bottomPoints ?? mark.bottomPoints)
                  : mark.bottomPoints,
            }),
        path: geometry.d,
        dataPoints: mark.dataPoints?.map((point, index) => ({
          ...point,
          ...(positions.get(mark.pointKeys?.[index] ?? '') ?? point),
        })),
      };
    }
    if (mark.type === 'arc' && geometry.type === 'arc')
      return { ...mark, ...geometry, center: { x: geometry.cx, y: geometry.cy } };
    if (mark.type === 'rect' && geometry.type === 'rect') return { ...mark, ...geometry };
    if (mark.type === 'point' && geometry.type === 'point')
      return { ...mark, ...geometry, r: geometry.r ?? mark.r };
    return mark;
  });
}
