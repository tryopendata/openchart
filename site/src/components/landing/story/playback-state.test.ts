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

const mutations = () => new Promise((resolve) => setTimeout(resolve, 0));

it("waits until the toggle first reads Pause, then reports playing and stopped", async () => {
  const { figure, toggle } = figureWithToggle("Play");
  stop = watchPlaybackState(figure);
  expect(figure.dataset.playbackState).toBe("waiting");

  toggle.setAttribute("aria-label", "Pause");
  await mutations();
  expect(figure.dataset.playbackState).toBe("playing");

  toggle.setAttribute("aria-label", "Play");
  await mutations();
  expect(figure.dataset.playbackState).toBe("stopped");
});

it("stays waiting on a scripted click that starts nothing", async () => {
  const { figure, toggle } = figureWithToggle("Play");
  stop = watchPlaybackState(figure);
  toggle.click();
  await mutations();
  expect(figure.dataset.playbackState).toBe("waiting");
});
