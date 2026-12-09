/**
 * Regressions for the stage's render lifecycle with real mounts: the previous
 * render survives a failed mount, every render gets its own warning sink, and
 * the empty state and replay leave one consistent stage. share-url belongs to
 * another module with its own tests, so the issue link is stubbed here.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoMountError, mountDemo } from "../demo-mount";
import { createStage, type Stage } from "./stage";

vi.mock("./share-url", () => ({
  reportIssueUrl: () => "https://github.com/tryopendata/openchart/issues/new?title=Mount",
}));

const rows = [
  { year: "2020", value: 1 },
  { year: "2021", value: 3 },
  { year: "2022", value: 2 },
];

const lineSpec = {
  mark: "line",
  data: rows,
  encoding: {
    x: { field: "year", type: "ordinal" },
    y: { field: "value", type: "quantitative" },
  },
  chrome: { title: "A line" },
} as VizSpec;

const barSpec = {
  ...lineSpec,
  mark: "bar",
  encoding: {
    x: { field: "year", type: "nominal" },
    y: { field: "value", type: "quantitative" },
  },
  chrome: { title: "A bar" },
} as VizSpec;

const light = { dark: false, theme: "site" } as const;
const stages: Stage[] = [];

function stageIn(mount?: typeof mountDemo, log: (error: unknown) => void = () => {}) {
  const element = document.createElement("div");
  document.body.append(element);
  const stage = createStage(element, mount, log);
  stages.push(stage);
  return { element, stage };
}

/** A mount that works until `failNext()`, then throws a DemoMountError. */
function failingMount() {
  let fail = false;
  const mount: typeof mountDemo = (target, spec, options) => {
    if (fail) throw new DemoMountError("boom", { cause: new Error("renderer exploded") });
    return mountDemo(target, spec, options);
  };
  return { mount, failNext: () => (fail = true) };
}

afterEach(() => {
  for (const stage of stages.splice(0)) stage.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("a failed mount", () => {
  it("keeps the previous chart drawn and live", () => {
    const { mount, failNext } = failingMount();
    const { element, stage } = stageIn(mount);
    stage.render(lineSpec, light);
    const previous = element.querySelector(".demo-live");
    failNext();

    const result = stage.render(barSpec, light);

    expect(result.problem).toMatchObject({
      code: "MOUNT_FAILED",
      severity: "error",
      message: "boom",
    });
    expect([...element.querySelectorAll(".demo-live")]).toEqual([previous]);
    expect(previous?.querySelector("svg")).not.toBeNull();
  });

  it("lets replay remount the last good spec, not the one that failed", () => {
    const { mount, failNext } = failingMount();
    const { element, stage } = stageIn(mount);
    stage.render(lineSpec, light);
    failNext();
    stage.render(barSpec, light);

    expect(() => stage.replay()).not.toThrow();
    expect(element.querySelectorAll(".demo-live")).toHaveLength(1);
  });

  it("rethrows an error that is not a DemoMountError", () => {
    const bug = new TypeError("a bug in the page");
    const { stage } = stageIn(() => {
      throw bug;
    });

    expect(() => stage.render(lineSpec, light)).toThrow(bug);
  });
});

describe("compile warnings", () => {
  it("reach every render of the same spec, not just the first", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const warned = { ...lineSpec, labels: { highlightedOnly: true } } as unknown as VizSpec;
    const { stage } = stageIn();

    const renders = [
      stage.render(warned, light),
      stage.render(warned, light),
      stage.render(warned, light),
    ];

    for (const { warnings } of renders) {
      expect(warnings).toContainEqual(
        expect.objectContaining({
          severity: "warning",
          code: "WARNING",
          message: expect.stringContaining("highlightedOnly"),
        }),
      );
    }
  });
});

describe("dark mode", () => {
  it("records the mode the stage last rendered in", () => {
    const { element, stage } = stageIn();

    stage.render(lineSpec, { dark: true, theme: "site" });
    expect(element.dataset.dark).toBe("true");

    stage.render(lineSpec, light);
    expect(element.dataset.dark).toBe("false");
  });
});

describe("the empty state", () => {
  it("clears the stale mark, and a later render removes the template buttons", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);
    stage.markStale(true);

    stage.showTemplates([{ id: "demo/one", title: "One", text: "{}" }], () => {});
    expect(element).not.toHaveAttribute("data-stale");

    stage.render(barSpec, light);
    expect(element.querySelector("button[data-template]")).toBeNull();
    expect(element.querySelectorAll(".demo-live")).toHaveLength(1);
  });

  it("leaves nothing for replay to bring back", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);
    stage.showTemplates([], () => {});

    stage.replay();

    expect(element.querySelector(".demo-live")).toBeNull();
  });
});

describe("rerender", () => {
  const live = (element: HTMLElement) => element.querySelector(".demo-live");

  it("redraws the last good spec with the patched options", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);
    const before = live(element);

    const outcome = stage.rerender({ dark: true });

    expect(outcome?.problem).toBeUndefined();
    expect(live(element)).not.toBe(before);
    expect(element.dataset.dark).toBe("true");
    expect(element).toHaveTextContent("A line");
  });

  it("draws nothing when no option changes", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);
    const before = live(element);

    expect(stage.rerender({ dark: false, theme: "site" })).toBeUndefined();
    expect(stage.rerender({})).toBeUndefined();
    expect(live(element)).toBe(before);
  });

  it("draws nothing before a render, after the empty state, or after only failed mounts", () => {
    const { mount, failNext } = failingMount();
    const { element, stage } = stageIn(mount);
    expect(stage.rerender({ dark: true })).toBeUndefined();
    expect(stage.hasRender()).toBe(false);

    stage.render(lineSpec, light);
    expect(stage.hasRender()).toBe(true);
    stage.showTemplates([], () => {});
    expect(stage.rerender({ dark: true })).toBeUndefined();
    expect(stage.hasRender()).toBe(false);

    failNext();
    stage.render(lineSpec, light);
    expect(stage.hasRender()).toBe(false);
    expect(live(element)).toBeNull();
  });

  it("keeps the earlier patches for the next one", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);
    stage.rerender({ dark: true });

    stage.rerender({ width: 360 });

    expect(element.dataset.dark).toBe("true");
    expect(stage.rerender({ dark: true, width: 360 })).toBeUndefined();
  });
});

describe("width", () => {
  it("holds the stage to the chosen width, and Fit releases it", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, { ...light, width: 600 });
    expect(element.style.maxWidth).toBe("600px");
    expect(element).toHaveAttribute("data-width");

    stage.rerender({ width: undefined });

    expect(element.style.maxWidth).toBe("");
    expect(element).not.toHaveAttribute("data-width");
  });
});
