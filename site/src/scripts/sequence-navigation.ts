/** A step button scrubs the same frames as Play, omitting the holds between moves. */
import type { SequenceSpec } from "@opendata-ai/openchart-core";

/** Keep a long jump short enough to feel like one button action. */
const MAX_TRAVEL_MS = 1000;

/** Map motion time back onto the authored clock, including partial moves when interrupted. */
export function stepTravel(spec: SequenceSpec, current: number, id: string) {
  const intro = spec.intro?.durationMs ?? 0;
  const intervals = [{ atMs: 0, durationMs: intro }, ...spec.steps];
  const position = (ms: number) =>
    intervals.reduce(
      (sum, { atMs, durationMs }) => sum + Math.max(0, Math.min(ms - atMs, durationMs)),
      0,
    );
  const target = spec.steps.find((step) => step.id === id);
  // The full chart is already drawn. Rewinding to seek(0) would erase it.
  const from = position(current);
  const to = target ? position(target.atMs + target.durationMs) : intro;
  const last = spec.steps.at(-1);
  // Only skip a round trip when the chart is already showing the requested
  // full view. Shortcuts through the opposite end would reverse the slider.
  if (last && !spec.intro?.spec && Object.keys(last.spec).length === 0) {
    const finish = position(last.atMs + last.durationMs);
    if ((from === intro && to === finish) || (from === finish && to === intro)) return;
  }

  if (from === to) return;
  const duration = Math.min(Math.abs(to - from), MAX_TRAVEL_MS);
  return (elapsed: number) => {
    if (elapsed >= duration) return;
    if (elapsed <= 0) return current;
    let distance = from + (to - from) * (elapsed / duration);
    for (const { atMs, durationMs } of intervals) {
      if (distance < durationMs) return atMs + distance;
      distance -= durationMs;
    }
  };
}
