/** Connect one documentation timeline to its current live chart, including remounts. */
import type { SequenceResult, SequenceSpec } from "@opendata-ai/openchart-core";
import {
  type ChartSequenceController,
  chartSequence,
  type SequenceBinding,
} from "@opendata-ai/openchart-vanilla/sequence";
import { DEMO_ATTR } from "../lib/demo/markup";
import { DemoSpecError } from "./demo-spec";

/** A binding and the controls to connect once the chart accepts it. */
export type DemoSequence = {
  binding: SequenceBinding;
  connect: (controller: ChartSequenceController) => () => void;
};

/** Read the authored companion once. Reuse the controls after eviction and remount.
 * @throws {SyntaxError} For malformed JSON.
 * @throws {DemoSpecError} For incomplete control markup.
 */
export function wireSequence(group: HTMLElement): DemoSequence {
  const spec: SequenceSpec = JSON.parse(group.getAttribute(DEMO_ATTR.sequence) ?? "null");
  const play = group.querySelector<HTMLButtonElement>("[data-play]");
  const replay = group.querySelector<HTMLButtonElement>("[data-restart]");
  const scrub = group.querySelector<HTMLInputElement>("input");
  const time = group.querySelector("output");
  const description = group.querySelector("[role=status]");
  const steps = Array.from(group.querySelectorAll<HTMLButtonElement>("[data-step]"));
  if (!play || !replay || !scrub || !time || !description)
    throw new DemoSpecError("Incomplete sequence controls.");
  return {
    binding: chartSequence(spec),
    connect(controller) {
      const abort = new AbortController();
      const { signal } = abort;
      let running = false;
      const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
      let finished = false;
      const availability = () => {
        play.disabled = preference.matches || finished;
        replay.disabled = preference.matches;
      };
      preference.addEventListener("change", availability, { signal });
      const report = (result: SequenceResult<void>) => {
        if (!result.ok)
          description.textContent = result.diagnostics.map((d) => d.message).join(" ");
      };
      play.addEventListener(
        "click",
        () => report(running ? controller.pause() : controller.play()),
        { signal },
      );
      replay.addEventListener("click", () => report(controller.replay()), { signal });
      scrub.addEventListener("input", () => report(controller.seek(scrub.valueAsNumber)), {
        signal,
      });
      for (const button of steps)
        button.addEventListener(
          "click",
          () =>
            report(
              button.dataset.step ? controller.goTo(button.dataset.step) : controller.showBase(),
            ),
          { signal },
        );
      let previous: string | null | undefined;
      const unsubscribe = controller.subscribe(({ timeMs, durationMs, playing, stepId, ended }) => {
        if (previous === undefined || finished !== ended) {
          finished = ended;
          availability();
        }
        if (running !== playing || previous === undefined) {
          running = playing;
          play.textContent = playing ? "Pause" : "Play";
        }
        scrub.max = String(durationMs);
        scrub.value = String(timeMs);
        const stamp = `${(timeMs / 1000).toFixed(1)} / ${(durationMs / 1000).toFixed(1)} s`;
        if (time.value !== stamp) {
          time.value = stamp;
          scrub.setAttribute("aria-valuetext", stamp);
        }
        if (stepId !== previous) {
          previous = stepId;
          for (const button of steps)
            button.setAttribute("aria-pressed", String(button.dataset.step === (stepId ?? "")));
          description.textContent =
            (steps.find((button) => button.dataset.step === stepId) ?? steps[0])?.dataset.caption ??
            "";
        }
      });
      return () => {
        abort.abort();
        unsubscribe();
      };
    },
  };
}
