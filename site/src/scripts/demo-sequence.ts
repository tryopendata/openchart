/** Connect one documentation timeline to its current live chart, including remounts. */
import type { SequenceResult, SequenceSpec } from "@opendata-ai/openchart-core";
import {
  type ChartSequenceController,
  chartSequence,
  type SequenceBinding,
} from "@opendata-ai/openchart-vanilla/sequence";
import { DEMO_ATTR } from "../lib/demo/markup";
import { DemoSpecError } from "./demo-spec";
import { stepTravel } from "./sequence-navigation";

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
      const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
      let running = false;
      let finished = false;
      let current = spec.intro?.durationMs ?? 0;
      let displayed = "";
      let active: string | undefined;
      let frame: number | undefined;
      let destination: string | undefined;
      const report = (result: SequenceResult<void>) => {
        if (!result.ok)
          description.textContent = result.diagnostics.map((d) => d.message).join(" ");
      };
      const select = (id: string) => {
        if (id === active) return;
        active = id;
        for (const button of steps)
          button.setAttribute("aria-pressed", String(button.dataset.step === id));
        description.textContent =
          (steps.find((button) => button.dataset.step === id) ?? steps[0])?.dataset.caption ?? "";
      };
      const transport = () => {
        const moving = running || destination !== undefined;
        const disabled = preference.matches || (finished && !moving);
        if (play.disabled !== disabled) play.disabled = disabled;
        if (replay.disabled !== preference.matches) replay.disabled = preference.matches;
        const label = moving ? "Pause" : "Play";
        if (play.textContent !== label) play.textContent = label;
      };
      const cancel = () => {
        if (frame !== undefined) cancelAnimationFrame(frame);
        frame = undefined;
        destination = undefined;
      };
      // Cancelling before the first frame can leave the player unchanged.
      // In that case subscribe won't fire to restore the pressed button.
      const command = (run: () => SequenceResult<void>) => {
        cancel();
        const result = run();
        select(displayed);
        transport();
        report(result);
      };
      const settle = (id: string) =>
        command(() => (id ? controller.goTo(id) : controller.showBase()));
      const move = (id: string) => {
        cancel();
        if (preference.matches) return settle(id);
        const paused = controller.pause();
        if (!paused.ok) return report(paused);
        const sample = stepTravel(spec, current, id);
        if (!sample) return settle(id);
        destination = id;
        select(id);
        transport();
        const start = performance.now();
        const tick = (now: number) => {
          const ms = sample(now - start);
          if (ms === undefined) return settle(id);
          const result = controller.seek(ms);
          if (!result.ok) {
            cancel();
            transport();
            return report(result);
          }
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      };

      const pause = () => command(() => controller.pause());
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.hidden && destination !== undefined) pause();
        },
        { signal },
      );
      preference.addEventListener(
        "change",
        () => {
          if (preference.matches && destination !== undefined) settle(destination);
          transport();
        },
        { signal },
      );
      play.addEventListener(
        "click",
        () => {
          if (running || destination !== undefined) pause();
          else report(controller.play());
        },
        { signal },
      );
      replay.addEventListener("click", () => command(() => controller.replay()), { signal });
      scrub.addEventListener("input", () => command(() => controller.seek(scrub.valueAsNumber)), {
        signal,
      });
      for (const button of steps)
        button.addEventListener("click", () => move(button.dataset.step ?? ""), { signal });
      const unsubscribe = controller.subscribe(({ timeMs, durationMs, playing, stepId, ended }) => {
        current = stepId === null ? (spec.intro?.durationMs ?? 0) : timeMs;
        finished = ended;
        running = playing;
        transport();
        scrub.max = String(durationMs);
        scrub.value = String(timeMs);
        const stamp = `${(timeMs / 1000).toFixed(1)} / ${(durationMs / 1000).toFixed(1)} s`;
        if (time.value !== stamp) {
          time.value = stamp;
          scrub.setAttribute("aria-valuetext", stamp);
        }
        displayed = stepId === "intro" ? "" : (stepId ?? "");
        select(destination ?? displayed);
      });
      return () => {
        cancel();
        abort.abort();
        unsubscribe();
      };
    },
  };
}
