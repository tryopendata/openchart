/**
 * The render stage: mounts each checked spec with mountDemo, keeps the last
 * good render when a new one fails or the text is invalid, marks it stale, and
 * shows the template buttons when the editor is empty.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import type { mountDemo } from "../demo-mount";
import type { Problem, Template } from "./types";

export type StageRender = {
  dark: boolean;
  theme: "spec" | "site";
  renderer?: "svg" | "canvas";
  entrance?: boolean;
};

/** The stage a page owns. */
export interface Stage {
  /** Mounts the spec in place of the last render; on failure the last render stays and a problem comes back. */
  render(spec: VizSpec, options: StageRender): { warnings: Problem[]; problem?: Problem };
  markStale(stale: boolean): void;
  showTemplates(templates: readonly Template[], onPick: (template: Template) => void): void;
  /** Remounts the last good spec once with its entrance. */
  replay(): void;
  destroy(): void;
}

/** Creates the stage in `element`. `mount` and `log` are injectable for tests. */
export function createStage(
  _element: HTMLElement,
  _mount?: typeof mountDemo,
  _log?: (error: unknown) => void,
): Stage {
  throw new Error("not implemented");
}
