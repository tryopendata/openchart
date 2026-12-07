/** Exposes the library playback control state to the following demo without a duration timer. */
export function watchPlaybackState(figure: HTMLDivElement): () => void {
  let started = false;
  let readerInput = false;
  const report = () => {
    const toggle = figure.querySelector(".oc-playback-play");
    const playing = toggle?.getAttribute("aria-label") === "Pause";
    if (playing) started = true;
    figure.dataset.playbackState = playing
      ? "playing"
      : started || readerInput || figure.dataset.playbackState === "stopped"
        ? "stopped"
        : "waiting";
  };
  const input = (event: Event) => {
    if (!event.isTrusted) return;
    readerInput = true;
    queueMicrotask(report);
  };
  const observer = new MutationObserver(report);
  observer.observe(figure, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["aria-label"],
  });
  figure.addEventListener("click", input);
  figure.addEventListener("keydown", input);
  report();
  return () => {
    observer.disconnect();
    figure.removeEventListener("click", input);
    figure.removeEventListener("keydown", input);
  };
}
