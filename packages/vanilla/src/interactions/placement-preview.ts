/** Draw placement feedback and convert pointer positions into authored annotations. */
import type { Annotation, AnnotationPlacementTool, ChartLayout } from '@opendata-ai/openchart-core';
import { hasExplicitColor } from '@opendata-ai/openchart-core/internal';
import { defaultRangeOpacity } from '@opendata-ai/openchart-engine/internal';
import { annotationXInvert, invertScale } from './invert';

/** A location in the chart's SVG viewBox. */
export interface PlacementPoint {
  x: number;
  y: number;
}

const NS = 'http://www.w3.org/2000/svg';

/** Draw a range across the full perpendicular plot dimension. */
export function drawRangePreview(
  svg: SVGSVGElement,
  layout: ChartLayout,
  from: PlacementPoint,
  to: PlacementPoint,
  axis: 'x' | 'y',
): SVGRectElement {
  const rect = document.createElementNS(NS, 'rect');
  const area = layout.area;
  const attrs = {
    class: 'oc-placement-preview',
    x: axis === 'x' ? Math.min(from.x, to.x) : area.x,
    y: axis === 'y' ? Math.min(from.y, to.y) : area.y,
    width: axis === 'x' ? Math.abs(to.x - from.x) : area.width,
    height: axis === 'y' ? Math.abs(to.y - from.y) : area.height,
    fill: layout.theme.colors.annotationRangeFill,
    'fill-opacity': defaultRangeOpacity(
      layout.theme.colors.annotationRangeFill,
      hasExplicitColor(layout.theme, 'annotationRangeFill'),
    ),
    'pointer-events': 'none',
  };
  for (const [key, value] of Object.entries(attrs)) rect.setAttribute(key, String(value));
  svg.append(rect);
  return rect;
}

/** Draw the placement crosshair at a viewBox position, using the chart text color. */
export function drawPlacementCursor(svg: SVGSVGElement, x: number, y: number): SVGGElement {
  const group = document.createElementNS(NS, 'g');
  group.setAttribute('class', 'oc-placement-cursor');
  group.setAttribute('transform', `translate(${x}, ${y})`);
  group.setAttribute('pointer-events', 'none');
  group.setAttribute('stroke', 'var(--oc-text-color, currentColor)');
  for (const attrs of [
    { x1: -6, x2: 6, y1: 0, y2: 0 },
    { x1: 0, x2: 0, y1: -6, y2: 6 },
  ]) {
    const line = document.createElementNS(NS, 'line');
    for (const [key, value] of Object.entries(attrs)) line.setAttribute(key, String(value));
    group.append(line);
  }
  svg.append(group);
  return group;
}

/**
 * Resolve the requested or dragged axis, falling back to an available inversion. With independent
 * x, a requested x names no single scale, so it is refused rather than placed on y.
 */
export function placementRangeAxis(
  layout: ChartLayout,
  tool: AnnotationPlacementTool,
  start: PlacementPoint,
  to: PlacementPoint,
): 'x' | 'y' | undefined {
  if (tool.axis === 'x' && layout.independentX) return undefined;
  const axis = tool.axis ?? (Math.abs(to.x - start.x) >= Math.abs(to.y - start.y) ? 'x' : 'y');
  const xInvert = annotationXInvert(layout);
  if (axis === 'x') return xInvert ? 'x' : layout.yInvert ? 'y' : undefined;
  return layout.yInvert ? 'y' : xInvert ? 'x' : undefined;
}

/** Convert a placement's pixels into an authored annotation with an empty label. */
export function placementAnnotation(
  layout: ChartLayout,
  tool: AnnotationPlacementTool,
  to: PlacementPoint,
  start?: PlacementPoint,
): Annotation | undefined {
  const { yInvert } = layout;
  const xInvert = annotationXInvert(layout);
  if (tool.type === 'text') {
    if (xInvert && yInvert)
      return {
        type: 'text',
        x: invertScale(xInvert, to.x),
        y: invertScale(yInvert, to.y),
        text: '',
      };
  } else if (tool.type === 'refline') {
    const axis = tool.axis ?? (yInvert && (!yInvert.domain || !xInvert) ? 'y' : 'x');
    const invert = axis === 'x' ? xInvert : yInvert;
    if (invert) return { type: 'refline', [axis]: invertScale(invert, to[axis]) };
  } else if (start) {
    const axis = placementRangeAxis(layout, tool, start, to);
    const invert = axis === 'x' ? xInvert : yInvert;
    if (axis && invert) {
      const low = Math.min(start[axis], to[axis]);
      const high = Math.max(start[axis], to[axis]);
      return axis === 'x'
        ? { type: 'range', x1: invertScale(invert, low), x2: invertScale(invert, high) }
        : { type: 'range', y1: invertScale(invert, high), y2: invertScale(invert, low) };
    }
  }
}

/** Convert a pointer to clamped chart viewBox coordinates. */
export function placementPoint(
  svg: SVGSVGElement,
  layout: ChartLayout,
  event: MouseEvent | TouchEvent,
): PlacementPoint | undefined {
  const pointer = 'touches' in event ? event.touches[0] : event;
  if (!pointer) return;
  const { area } = layout;
  const rect = svg.getBoundingClientRect();
  const box = svg.viewBox?.baseVal;
  return {
    x: Math.max(
      area.x,
      Math.min(
        area.x + area.width,
        (box?.x ?? 0) +
          (pointer.clientX - rect.left) * (box?.width && rect.width ? box.width / rect.width : 1),
      ),
    ),
    y: Math.max(
      area.y,
      Math.min(
        area.y + area.height,
        (box?.y ?? 0) +
          (pointer.clientY - rect.top) *
            (box?.height && rect.height ? box.height / rect.height : 1),
      ),
    ),
  };
}
