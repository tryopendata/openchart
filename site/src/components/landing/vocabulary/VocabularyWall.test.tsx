/**
 * The VocabularyWall island over server-rendered tiles, with motion off (the
 * reduced-motion path, where the filter is instant): the server HTML has no
 * filter buttons, choosing an intent hides the other tiles and records it in
 * the URL hash, arriving on a hash filters and brings the wall into view, and
 * every applied filter is announced. The reader's motion preference is happy-dom's
 * own `prefers-reduced-motion` setting, so the real `withMotion` runs nothing.
 */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadMotionTools } from "../../../scripts/motion/register";
import { VocabularyWall } from "./VocabularyWall";

const intents = [
  { id: "comparison", label: "Comparison", count: 2 },
  { id: "distribution", label: "Distribution", count: 1 },
] as const;

function wall() {
  return (
    <VocabularyWall intents={[...intents]} total={3} sectionId="vocabulary">
      <ul>
        {[
          ["comparison/column-basic", "comparison", "Column"],
          ["comparison/barlist-basic", "comparison", "Bar list"],
          ["distribution/histogram-bins", "distribution", "Histogram"],
        ].map(([demo, intent, label]) => (
          <li key={demo} data-vocabulary-tile={demo} data-intent={intent}>
            <div data-demo-stage />
            <a href={`/docs/${intent}/x/`}>{label}</a>
          </li>
        ))}
      </ul>
    </VocabularyWall>
  );
}

/** The wall inside its section, as the page has it, so arrival can scroll to the section. */
function renderWall() {
  const section = document.createElement("section");
  section.id = "vocabulary";
  section.scrollIntoView = vi.fn();
  document.body.append(section);
  render(wall(), { container: section });
  return section;
}

type MotionSettings = { device: { prefersReducedMotion: string } };
const motionSettings = () =>
  (window as unknown as { happyDOM: { settings: MotionSettings } }).happyDOM.settings.device;
const defaultMotion = motionSettings().prefersReducedMotion;

/**
 * Puts the page at a URL, as an arrival does. happy-dom fires a hashchange after
 * `replaceState` when the hash changes (browsers do not), so wait for that event
 * before an island mounts, or it would follow a hash the page never navigated to.
 */
async function arriveAt(url: string) {
  const target = new URL(url, window.location.href).href;
  if (new URL(target).hash === window.location.hash) {
    window.history.replaceState(null, "", url);
    return;
  }
  const settled = new Promise<void>((resolve) => {
    const settle = (event: HashChangeEvent) => {
      if (event.newURL !== target) return;
      window.removeEventListener("hashchange", settle);
      resolve();
    };
    window.addEventListener("hashchange", settle);
  });
  window.history.replaceState(null, "", url);
  await settled;
}

const shownLinks = () => screen.queryAllByRole("link").map((link) => link.textContent);

beforeEach(() => {
  motionSettings().prefersReducedMotion = "reduce";
});

afterEach(async () => {
  // Unmount first, so no island follows the hash back to the start.
  cleanup();
  document.body.innerHTML = "";
  await arriveAt("/");
  motionSettings().prefersReducedMotion = defaultMotion;
});

// Loading the real plugins starts ScrollTrigger's page-wide sync interval.
afterAll(async () => {
  const { ScrollTrigger } = await import("gsap/ScrollTrigger");
  ScrollTrigger.disable();
});

describe("the vocabulary wall", () => {
  it("sends no filter buttons in the server HTML, only every tile", () => {
    const html = renderToString(wall());
    expect(html).not.toContain("<button");
    expect(html).toContain("Histogram");
  });

  it("starts on All with every tile shown, the counts kept out of the button names", () => {
    renderWall();
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Distribution" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(shownLinks()).toEqual(["Column", "Bar list", "Histogram"]);
  });

  it("filters to one intent, records it in the hash and announces it, then goes back to All", async () => {
    const user = userEvent.setup();
    renderWall();
    // GSAP has loaded, so only the reader's preference keeps the filter instant.
    await act(() => loadMotionTools());
    await user.click(screen.getByRole("button", { name: "Comparison" }));
    expect(screen.getByRole("button", { name: "Comparison" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(shownLinks()).toEqual(["Column", "Bar list"]);
    // No tween touched a tile: the filter applied at once.
    expect(document.querySelectorAll("[data-vocabulary-tile][style]")).toHaveLength(0);
    expect(window.location.hash).toBe("#vocabulary=comparison");
    expect(await screen.findByText("Showing 2 comparison charts.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "All" }));
    expect(shownLinks()).toEqual(["Column", "Bar list", "Histogram"]);
    expect(window.location.hash).toBe("#vocabulary");
    expect(screen.getByText("Showing all 3 charts.")).toBeInTheDocument();
  });

  it("on arriving at a filter's hash, filters, announces it and brings the wall into view", async () => {
    await arriveAt("/#vocabulary=distribution");
    const section = renderWall();
    expect(
      await screen.findByRole("button", { name: "Distribution", pressed: true }),
    ).toBeVisible();
    expect(shownLinks()).toEqual(["Histogram"]);
    expect(screen.getByText("Showing 1 distribution chart.")).toBeInTheDocument();
    expect(section.scrollIntoView).toHaveBeenCalledOnce();
  });

  it("stays put on a hash that is not the wall's, and follows a link to a filter within the page", async () => {
    await arriveAt("/#frameworks");
    const section = renderWall();
    expect(shownLinks()).toEqual(["Column", "Bar list", "Histogram"]);
    expect(section.scrollIntoView).not.toHaveBeenCalled();

    // What following an in-page link does: change the hash, which fires one hashchange.
    window.location.hash = "#vocabulary=comparison";
    expect(await screen.findByRole("button", { name: "Comparison", pressed: true })).toBeVisible();
    // The list can filter a render after the button presses; wait for it under a loaded suite.
    await waitFor(() => expect(shownLinks()).toEqual(["Column", "Bar list"]));
    expect(await screen.findByText("Showing 2 comparison charts.")).toBeInTheDocument();
    expect(section.scrollIntoView).toHaveBeenCalledOnce();
  });
});
