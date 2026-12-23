import type {
  AnnotationPlacementTool,
  ChartLayout,
  ScaleInvert,
} from '@opendata-ai/openchart-core';
import { annotationXInvert, invertScale } from './invert';
import type { PlacementPoint } from './placement-preview';

/** Spoken instructions shared by the surface and placement live region. */
export function placementArmMessage(type: AnnotationPlacementTool['type']): string {
  if (type === 'range')
    return 'Placing a range. Drag across the chart, or use the arrow keys and press Enter at each end. Escape cancels.';
  return `Placing a ${type === 'text' ? 'text note' : 'line'}. Click the chart, or use the arrow keys and press Enter. Escape cancels.`;
}

/** The current render and callbacks used by keyboard placement. */
export interface PlacementKeyboardState {
  layout: ChartLayout;
  live: HTMLElement;
  move(point: PlacementPoint): void;
  enter(point: PlacementPoint): void;
  escape(): void;
  rangeAxis(): 'x' | 'y' | undefined;
}

function middle(invert: ScaleInvert | undefined, start: number, size: number): number {
  return invert?.positions?.length
    ? invert.positions[Math.floor(invert.positions.length / 2)]
    : start + size / 2;
}
function step(
  invert: ScaleInvert | undefined,
  pixel: number,
  amount: number,
  size: number,
): number {
  const positions = invert?.positions;
  if (!positions?.length) return pixel + amount * size * 0.02;
  const sorted = [...positions].sort((a, b) => a - b);
  const index = sorted.reduce(
    (best, value, i) => (Math.abs(value - pixel) < Math.abs(sorted[best] - pixel) ? i : best),
    0,
  );
  return sorted[Math.max(0, Math.min(sorted.length - 1, index + amount))];
}
function spoken(invert: ScaleInvert | undefined, pixel: number): string {
  if (!invert) return '';
  const value = invertScale(invert, pixel);
  if (invert.domain) return String(value);
  if (invert.scaleType === 'time' || invert.scaleType === 'utc') return String(value).slice(0, 10);
  return typeof value === 'number' ? value.toPrecision(3) : value;
}

/** Wire arrow, Enter and Escape placement, keeping them out of chart navigation. */
export function wirePlacementKeyboard(
  surface: SVGRectElement,
  state: PlacementKeyboardState,
): () => void {
  let point: PlacementPoint | undefined;
  const { area, yInvert } = state.layout;
  const xInvert = annotationXInvert(state.layout);
  const keydown = (event: KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(event.key))
      return;
    const cancelledDrag = event.defaultPrevented;
    event.preventDefault();
    event.stopPropagation();
    if (cancelledDrag) return;
    if (event.key === 'Escape') {
      state.escape();
      return;
    }
    const initial = !point;
    point ??= { x: middle(xInvert, area.x, area.width), y: middle(yInvert, area.y, area.height) };
    if (event.key === 'Enter') {
      state.enter(point);
      return;
    }
    if (!initial) {
      const amount =
        (event.shiftKey ? 5 : 1) * (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1);
      const axis = state.rangeAxis();
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (axis !== 'y') point.x = step(xInvert, point.x, amount, area.width);
      } else if (axis !== 'x') point.y = step(yInvert, point.y, amount, area.height);
      point.x = Math.max(area.x, Math.min(area.x + area.width, point.x));
      point.y = Math.max(area.y, Math.min(area.y + area.height, point.y));
    }
    state.move({ ...point });
    const y = `y ${spoken(yInvert, point.y)}`;
    state.live.textContent = state.layout.independentX ? y : `x ${spoken(xInvert, point.x)}, ${y}`;
  };
  surface.addEventListener('keydown', keydown);
  return () => surface.removeEventListener('keydown', keydown);
}
