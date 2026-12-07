/** Holds the callout offset and copies it into a spec without changing the input. */
import type { ChartSpec } from "@opendata-ai/openchart-core";

/** The callout's offset from its anchor, in pixels. */
export type Offset = { dx: number; dy: number };

/** The callout's index in `spec.annotations`. */
export const CALLOUT_INDEX = 0;

/** The spec with its callout moved to `offset`; the spec itself is not changed. */
export function specWithOffset(spec: ChartSpec, offset: Offset): ChartSpec {
  const annotations = (spec.annotations ?? []).map((annotation, index) =>
    index === CALLOUT_INDEX ? { ...annotation, offset: { ...offset } } : annotation,
  );
  return { ...spec, annotations };
}
