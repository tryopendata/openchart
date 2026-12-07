/** One analytics payload for pointer players, carousels and transcript playback. */
import { track } from "../../lib/analytics";
import { Events } from "../../lib/events";
import type { DemoEvent } from "../player/controller";

export function reportDemo(id: string | undefined, event: DemoEvent): void {
  if (!id) return;
  track(Events.demoInteracted, {
    demo: id,
    page: location.pathname,
    action: event.kind,
    ...(event.kind === "seek" ? { chapter: event.chapter } : {}),
  });
}
