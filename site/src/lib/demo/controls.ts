/**
 * The reader controls under a demo's stage, written at build time: the state
 * buttons, Replay, the download buttons, the event log and the polite region
 * that announces a switch or an edit, and a scroll story's paragraphs. Every control ships `hidden`, and
 * scripts/demo-controls.ts reveals them once the stage is live, so a page
 * without JavaScript shows no dead control. A story's paragraphs are content,
 * so they show without JavaScript too, under the static chart. This module also
 * embeds the other states' (or story steps') specs, without the data they repeat from the demo's own spec, and
 * checks a demo's controls when the page builds.
 */
import {
  isChartSpec,
  isGeoMapSpec,
  isLayerSpec,
  isRaceSpec,
  type VizSpec,
} from "@opendata-ai/openchart-core";
import { prepareSequence } from "@opendata-ai/openchart-engine";
import type { DemoControls, DemoDef, DemoState } from "../../demos/types";
import { escapeHtml } from "./escape-html";
import { foldTargets } from "./fold-targets";
import { DEMO_ATTR, type EmbeddedDemoState, type SpecPath } from "./markup";
import { type SharedValue, splitSharedValues } from "./shared-values";
import { setValueAt } from "./spec-path";
import { InvalidDemoError, validateDemo } from "./validate";

/** The parts of a demo that decide its controls. */
export type ControlsDemo = Pick<DemoDef, "controls" | "mount">;

const EXPORT_LABELS = { svg: "Download SVG", png: "Download PNG", csv: "Download CSV" } as const;

/**
 * Whether the demo needs the controls script: it has controls, or it mounts in
 * edit mode, where each edit must be applied to its spec to stay put.
 */
export function needsControls(demo: ControlsDemo): boolean {
  return demo.controls !== undefined || demo.mount?.interaction === "edit";
}

function stateButtons(states: NonNullable<DemoControls["states"]>): string {
  const labels = [states.initialLabel, ...states.others.map(({ label }) => label)];
  const buttons = labels.map(
    (label, index) =>
      `<button type="button" class="demo-control" ${DEMO_ATTR.state}="${index}" aria-pressed="${index === 0}">${escapeHtml(label)}</button>`,
  );
  return `<div class="demo-states" role="group" aria-label="Chart states" hidden>${buttons.join("")}</div>`;
}

function sequenceControls({
  spec,
  opening,
  captions,
}: NonNullable<DemoControls["sequence"]>): string {
  const choices = spec.steps.map(
    (step) =>
      `<button class="demo-control" type="button" data-step="${escapeHtml(step.id)}" data-caption="${escapeHtml(captions[step.id] ?? step.name ?? step.id)}">${escapeHtml(step.name ?? step.id)}</button>`,
  );
  return `<div class="demo-sequence" role="group" aria-label="Chart timeline" ${DEMO_ATTR.sequence}="${escapeHtml(JSON.stringify(spec))}" hidden>
    <div class="demo-controls-row">
      <button class="demo-control" type="button" data-play>Play</button>
      <button class="demo-control" type="button" data-restart>Replay</button>
      <input type="range" min="0" step="1" value="0" aria-label="Time in milliseconds" />
      <output aria-live="off"></output>
    </div>
    <div class="demo-controls-row"><button class="demo-control" type="button" data-step="" data-caption="${escapeHtml(opening)}">Full chart</button>${choices.join("")}</div>
    <div role="status"></div>
  </div>`;
}

function actionButtons(controls: DemoControls): string {
  const replay = controls.replay
    ? `<button type="button" class="demo-control" ${DEMO_ATTR.replay} hidden>Replay</button>`
    : "";
  const downloads = (controls.exports ?? []).map(
    (format) =>
      `<button type="button" class="demo-control" ${DEMO_ATTR.exportFormat}="${format}" hidden>${EXPORT_LABELS[format]}</button>`,
  );
  const buttons = replay + downloads.join("");
  return buttons ? `<div class="demo-actions">${buttons}</div>` : "";
}

/** The row of buttons, or nothing when the demo has none. */
function buttonRow(controls: DemoControls): string {
  if (controls.sequence) return sequenceControls(controls.sequence);
  const states = controls.states ? stateButtons(controls.states) : "";
  const actions = actionButtons(controls);
  if (!states && !actions) return "";
  return `<div class="demo-controls-row">${states}${actions}</div>`;
}

/**
 * A scroll story's paragraphs, one `<li>` per step, the demo's own spec first.
 * They follow the stage inside the figure, so the stage can stay pinned while
 * they scroll past; nothing when the demo has no story.
 */
export function demoStoryHtml(demo: ControlsDemo): string {
  const story = demo.controls?.story;
  if (!story) return "";
  const texts = [story.initialText, ...story.steps.map(({ text }) => text)];
  const items = texts.map(
    (text, index) =>
      `<li class="demo-story-step" ${DEMO_ATTR.storyStep}="${index}"><p>${escapeHtml(text)}</p></li>`,
  );
  return `<ol class="demo-story" ${DEMO_ATTR.story}>${items.join("")}</ol>`;
}

/** The event log. It scrolls inside its own box, so it takes focus. */
const eventLog = (controls: DemoControls) =>
  controls.eventLog
    ? `<ol class="demo-events" ${DEMO_ATTR.events} aria-label="Chart events, newest first" tabindex="0" hidden></ol>`
    : "";

/**
 * The controls bar for `figure.demo-figure`, between the stage and the
 * figcaption, or an empty string when the demo needs none.
 */
export function demoControlsHtml(demo: ControlsDemo): string {
  if (!needsControls(demo)) return "";
  const controls = demo.controls ?? {};
  const status = `<span class="sr-only" role="status" aria-live="polite" ${DEMO_ATTR.controlsStatus}></span>`;
  // Button labels and the event log are interface, not content to search.
  return `<div class="demo-controls" ${DEMO_ATTR.controls} data-pagefind-ignore>${buttonRow(controls)}${eventLog(controls)}${status}</div>`;
}

/** The other states as the `data-demo-states` script's JSON, and the shared value blocks they add to the page. */
export type EmbeddedStates = { json: string; values: SharedValue[] };

/** The state's spec with `null` wherever it repeats the demo's own bulky values, and those paths. */
function withoutRepeats(state: VizSpec, own: VizSpec): { spec: VizSpec; fromSpec: SpecPath[] } {
  const ownValues = new Map(
    foldTargets(own).map(({ path, value }) => [JSON.stringify(path), JSON.stringify(value)]),
  );
  const fromSpec = foldTargets(state)
    .filter(({ path, value }) => ownValues.get(JSON.stringify(path)) === JSON.stringify(value))
    .map(({ path }) => path);
  if (fromSpec.length === 0) return { spec: state, fromSpec };
  const spec = structuredClone(state);
  for (const path of fromSpec) setValueAt(spec, path, null);
  return { spec, fromSpec };
}

function embedState(
  state: DemoState,
  own: VizSpec,
  pageShared: Set<string> | undefined,
): { state: EmbeddedDemoState; values: SharedValue[] } {
  const { spec, fromSpec } = withoutRepeats(state.spec, own);
  const split = splitSharedValues(spec, pageShared);
  const embedded = {
    label: state.label,
    spec: JSON.parse(split.specJson),
    fromSpec,
    shared: split.refs,
  };
  return { state: embedded, values: split.values };
}

/** The states after the demo's own spec: its state buttons' others, or its story's later steps. */
function otherSpecs(controls: DemoControls | undefined): readonly DemoState[] {
  if (controls?.story) {
    return controls.story.steps.map(({ spec }, index) => ({ label: `Step ${index + 1}`, spec }));
  }
  return controls?.states?.others ?? [];
}

/**
 * The demo's other states, ready to embed: bulky values a state repeats from
 * the demo's own spec are left out and copied back in the browser, and large
 * values it does not repeat go through the same shared values as a figure's
 * initial spec. Null when the demo has no states.
 *
 * @throws {FoldMarkerError} When a state's spec contains the text fold markers use.
 */
export function embeddedStates(
  controls: DemoControls | undefined,
  own: VizSpec,
  pageShared?: Set<string>,
): EmbeddedStates | null {
  const others = otherSpecs(controls);
  if (others.length === 0) return null;
  const embedded = others.map((state) => embedState(state, own, pageShared));
  return {
    json: JSON.stringify(embedded.map(({ state }) => state)),
    values: embedded.flatMap(({ values }) => values),
  };
}

/** The kinds of spec that take reader controls; each switches only to states of its own kind. */
type ControlsKind = "race" | "map" | "chart";

const isChart = (spec: VizSpec) => isChartSpec(spec) || isLayerSpec(spec);

const SAME_KIND: Record<ControlsKind, (spec: VizSpec) => boolean> = {
  race: isRaceSpec,
  map: isGeoMapSpec,
  chart: isChart,
};

function controlsKind(spec: VizSpec): ControlsKind | null {
  if (isRaceSpec(spec)) return "race";
  if (isGeoMapSpec(spec)) return "map";
  return isChart(spec) ? "chart" : null;
}

/** A story moves one chart as the page scrolls, so it takes no other control. */
function storyError(id: string): InvalidDemoError {
  return new InvalidDemoError(id, [
    {
      path: "controls.story",
      code: "INVALID_TYPE",
      message:
        "A scroll story can't be combined with state buttons, Replay, the event log, downloads or mount options.",
      suggestion: "Keep `controls.story` alone, or drop it and use `controls.states`.",
    },
  ]);
}

/** Whether the demo asks for anything beyond state buttons. */
function hasMoreThanStates({ controls, mount }: ControlsDemo): boolean {
  return Boolean(
    controls?.sequence ||
      controls?.replay ||
      controls?.eventLog ||
      controls?.exports?.length ||
      mount?.interaction ||
      mount?.renderer,
  );
}

function statesOnlyError(id: string, kind: "Race" | "Map", suggestion: string): InvalidDemoError {
  return new InvalidDemoError(id, [
    {
      path: "",
      code: "INVALID_TYPE",
      message: `${kind} demos support state buttons only.`,
      suggestion,
    },
  ]);
}

/**
 * Checks a demo's controls when its page builds. Races switch between race
 * specs and maps between map specs, with state buttons only. Other controls
 * and edit mode need a chart or layer. Every state passes spec validation.
 *
 * @throws {InvalidDemoError} Naming the demo id, and the state label for a state that fails.
 */
export function validateDemoControls(
  demo: Pick<DemoDef, "id" | "spec" | "controls" | "mount">,
): void {
  const { id, spec, controls } = demo;
  const kind = controlsKind(spec);
  if (controls?.sequence) {
    if (
      controls.states ||
      controls.replay ||
      controls.story ||
      controls.eventLog ||
      controls.exports ||
      demo.mount
    )
      throw new InvalidDemoError(id, [
        {
          path: "controls.sequence",
          code: "INVALID_TYPE",
          message: "A sequence needs exclusive control of a chart.",
          suggestion: "Use the sequence controls on their own.",
        },
      ]);
    const plan = prepareSequence(spec, controls.sequence.spec);
    if (!plan.ok)
      throw new InvalidDemoError(
        id,
        plan.diagnostics.map((d) => ({ ...d, code: "INVALID_TYPE" as const })),
      );
  }
  if (controls?.story && (controls.states || hasMoreThanStates(demo))) throw storyError(id);
  if (kind === "race" && (hasMoreThanStates(demo) || controls?.story)) {
    throw statesOnlyError(id, "Race", "Use the built-in race player for playback.");
  }
  if (!needsControls(demo)) return;
  if (kind === "map" && hasMoreThanStates(demo)) {
    throw statesOnlyError(
      id,
      "Map",
      "Remove `replay`, `eventLog`, `exports` and `mount` from the demo, or show the data as a chart or layer spec.",
    );
  }
  if (kind === null) {
    const type = String((spec as { type?: unknown }).type);
    throw new InvalidDemoError(id, [
      {
        path: "",
        code: "INVALID_TYPE",
        message: `Reader controls and edit mode work on chart and layer specs only, and this spec has type "${type}".`,
        suggestion:
          "Remove `controls` and `mount.interaction` from the demo, or show the chart as a chart or layer spec.",
      },
    ]);
  }
  const states = controls?.story
    ? controls.story.steps.map(({ text, spec: stepSpec }, index) => ({
        label: `step ${index + 1}, "${text.slice(0, 40)}"`,
        spec: stepSpec,
      }))
    : (controls?.states?.others ?? []);
  for (const state of states) {
    const stateId = controls?.story
      ? `${id} (story ${state.label})`
      : `${id} (state "${state.label}")`;
    validateDemo(stateId, state.spec);
    if (!SAME_KIND[kind](state.spec)) {
      throw new InvalidDemoError(stateId, [
        {
          path: "",
          code: "INVALID_TYPE",
          message: "The demo and this state use different spec types.",
          suggestion:
            "Use race specs for all states of a race demo, map specs for a map demo, and chart or layer specs for chart states.",
        },
      ]);
    }
  }
}
