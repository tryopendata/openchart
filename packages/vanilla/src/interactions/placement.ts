import type { AnnotationPlacementTool, ChartLayout } from '@opendata-ai/openchart-core';
import type { GestureEdit } from './gesture-edit';

/** The placement tool and its render lifecycle for one chart mount. */
export interface PlacementSession {
  /** Attach placement interactions to the rendered chart. */
  attach(svg: SVGSVGElement, layout: ChartLayout): void;
  /** Detach the current render's interactions. */
  detach(): void;
  /** Store the host's armed tool without notifying the host. */
  setTool(tool: AnnotationPlacementTool | null): void;
  /** Return the armed tool, or null. */
  getTool(): AnnotationPlacementTool | null;
  /** Release the session's resources. */
  destroy(): void;
}

/** Create a placement session. The scaffold only stores the armed tool. */
export function createPlacementSession(_deps: {
  root: HTMLElement;
  emit: (gesture: GestureEdit) => void;
  onToolChange: (tool: AnnotationPlacementTool | null) => void;
}): PlacementSession {
  let tool: AnnotationPlacementTool | null = null;
  return {
    attach() {},
    detach() {},
    setTool(value) {
      tool = value;
    },
    getTool: () => tool,
    destroy() {},
  };
}
