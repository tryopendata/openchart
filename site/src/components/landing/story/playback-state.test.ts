/** The playback figure's published state follows the library's play toggle. */
import { afterEach, expect, it } from "vitest";
import { watchPlaybackState } from "./playback-state";

let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  stop = undefined;
  document.body.innerHTML = "";
});

function figureWithToggle(label: string) {
  const figure = document.createElement("div");
  figure.innerHTML = `<button class="oc-playback-play" aria-label="${label}"></button>`;
  document.body.append(figure);
  const toggle = figure.querySelector("button") as HTMLButtonElement;
  return { figure, toggle };
}

/**
 * Resolves once the figure's mutation records have been delivered. This observer is
 * created after the watcher's, so the watcher has handled the same records first.
 */
function mutationsDelivered(figure: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      observer.disconnect();
      resolve();
    });
    observer.observe(figure, { attributes: true, subtree: true });
  });
}

it("waits until the toggle first reads Pause, then reports playing and stopped", async () => {
  const { figure, toggle } = figureWithToggle("Play");
  stop = watchPlaybackState(figure);
  expect(figure.dataset.playbackState).toBe("waiting");

  let delivered = mutationsDelivered(figure);
  toggle.setAttribute("aria-label", "Pause");
  await delivered;
  expect(figure.dataset.playbackState).toBe("playing");

  delivered = mutationsDelivered(figure);
  toggle.setAttribute("aria-label", "Play");
  await delivered;
  expect(figure.dataset.playbackState).toBe("stopped");
});

it("stays waiting on a scripted click that starts nothing", async () => {
  const { figure, toggle } = figureWithToggle("Play");
  stop = watchPlaybackState(figure);
  toggle.click();
  // The library rewrites its label on a redraw; a click it ignored still leaves it Play.
  const delivered = mutationsDelivered(figure);
  toggle.setAttribute("aria-label", "Play");
  await delivered;
  expect(figure.dataset.playbackState).toBe("waiting");
});
