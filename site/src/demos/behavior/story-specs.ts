/**
 * Turns a story written as a base spec plus cumulative patches into the full
 * spec at each step, merged the way `createChartStory` merges its steps. The
 * state-button demos (the gallery's map tour) and the scroll stories on the
 * scrollytelling page both build their steps here. Works for any spec type,
 * so a map story steps its camera the same way.
 */
import { deepMergeSpec, type VizSpec } from "@opendata-ai/openchart-core";
import type { DemoState, DemoStoryStep } from "../types";

/** One patch, as a `createChartStory` step's `spec` takes it. */
type Patch = Record<string, unknown>;

/** The base with every patch up to and including each step merged in. */
function mergedSpecs<Spec extends VizSpec>(base: Spec, patches: readonly Patch[]): Spec[] {
  let spec = base;
  return patches.map((patch) => {
    spec = deepMergeSpec(spec, patch) as Spec;
    return spec;
  });
}

/** State buttons: each step's label and the full spec it shows. */
export function storyStates<Spec extends VizSpec>(
  base: Spec,
  steps: readonly { label: string; patch: Patch }[],
): DemoState[] {
  const specs = mergedSpecs(
    base,
    steps.map(({ patch }) => patch),
  );
  return steps.map(({ label }, index) => ({ label, spec: specs[index] as Spec }));
}

/** Scroll story steps: each step's paragraph and the full spec the chart moves to. */
export function storySteps<Spec extends VizSpec>(
  base: Spec,
  steps: readonly { text: string; patch: Patch }[],
): DemoStoryStep[] {
  const specs = mergedSpecs(
    base,
    steps.map(({ patch }) => patch),
  );
  return steps.map(({ text }, index) => ({ text, spec: specs[index] as Spec }));
}
