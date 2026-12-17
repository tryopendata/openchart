/**
 * The stage mounts real specs with the real mountDemo; only the failure cases inject a
 * mount. Covers rendering, a failed mount (the previous chart stays live, with a full
 * problem and issue link), compile warnings, the stale mark, replay, the empty state,
 * redraws with patched options, the chosen width and teardown.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { within } from "@testing-library/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { site } from "../../config";
import { DemoMountError, mountDemo } from "../demo-mount";
import { createStage, type Stage } from "./stage";
import type { Template } from "./types";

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

const barSpec = { ...lineSpec, mark: "bar", chrome: { title: "A bar" } } as VizSpec;

/** A bar chart over a nominal x, which a line can't take. */
const nominalBarSpec = {
  ...lineSpec,
  mark: "bar",
  encoding: {
    x: { field: "year", type: "nominal" },
    y: { field: "value", type: "quantitative" },
  },
  chrome: { title: "A bar" },
} as VizSpec;

const tableSpec = {
  type: "table",
  data: rows,
  columns: [
    { key: "year", label: "Year" },
    { key: "value", label: "Value" },
  ],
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

/**
 * The issue a failed mount links to, written out here rather than built by share-url:
 * the stage has no encoded spec, so the body asks for the JSON as an attachment.
 */
function expectedIssueHref(message: string): string {
  const body = [
    `OpenChart version: ${site.version}`,
    "",
    "Error:",
    "```",
    message,
    "```",
    "",
    "The spec is too long for a link. Please attach the spec JSON to this issue.",
  ].join("\n");
  const query = new URLSearchParams({ title: "Playground: a valid spec failed to render", body });
  return `https://github.com/${site.repoName}/issues/new?${query}`;
}

afterEach(() => {
  for (const stage of stages.splice(0)) stage.destroy();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("render", () => {
  it("mounts a chart spec as an SVG in the stage", () => {
    const { element, stage } = stageIn();

    const result = stage.render(lineSpec, light);

    expect(result.problem).toBeUndefined();
    expect(element.querySelector("svg")).not.toBeNull();
  });

  it("mounts a table spec as a table", () => {
    const { element, stage } = stageIn();

    const result = stage.render(tableSpec, light);

    expect(result.problem).toBeUndefined();
    expect(within(element).getByText("Year")).toBeDefined();
  });

  it("replaces the previous render so one live host remains", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);
    const first = element.querySelector(".demo-live");

    stage.render(barSpec, light);

    const hosts = element.querySelectorAll(".demo-live");
    expect(hosts).toHaveLength(1);
    expect(hosts[0]).not.toBe(first);
    expect(first?.isConnected).toBe(false);
  });

  it("collects the compile warning on every render of the same spec, not just the first", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const warned = { ...lineSpec, labels: { highlightedOnly: true } } as unknown as VizSpec;
    const { stage } = stageIn();

    const renders = [
      stage.render(warned, light),
      stage.render(warned, light),
      stage.render(warned, light),
    ];

    for (const outcome of renders) {
      expect(outcome).toEqual({
        warnings: [
          {
            severity: "warning",
            code: "WARNING",
            message: "labels.highlightedOnly has no effect without encoding.color.highlight.",
          },
        ],
      });
    }
  });
});

describe("a mount that throws", () => {
  function failingStage() {
    const error = new DemoMountError("boom", { cause: new Error("renderer exploded") });
    let fail = false;
    const mount: typeof mountDemo = (target, spec, options) => {
      if (fail) throw error;
      return mountDemo(target, spec, options);
    };
    const log = vi.fn();
    const made = stageIn(mount, log);
    return {
      ...made,
      log,
      error,
      failNext: () => {
        fail = true;
      },
    };
  }

  it("returns a MOUNT_FAILED problem with a prefilled issue link and keeps the previous chart drawn and live", () => {
    const { element, stage, failNext } = failingStage();
    stage.render(lineSpec, light);
    const previous = element.querySelector(".demo-live");
    expect(previous?.querySelector("svg")).not.toBeNull();
    failNext();

    const result = stage.render(nominalBarSpec, light);

    expect(result).toEqual({
      warnings: [],
      problem: {
        severity: "error",
        code: "MOUNT_FAILED",
        message: "boom",
        link: { label: "Report this", href: expectedIssueHref("boom") },
      },
    });
    expect([...element.querySelectorAll(".demo-live")]).toEqual([previous]);
    expect(previous?.querySelector("svg")).not.toBeNull();
    expect(element).toHaveTextContent("A line");
    expect(stage.hasRender()).toBe(true);
  });

  it("lets replay remount the last good spec, not the one that failed", () => {
    // Fails only the bar's mount, so replay's own mount can succeed.
    const mounted: unknown[] = [];
    const failsOnce: typeof mountDemo = (target, spec, options) => {
      if (spec === nominalBarSpec) throw new DemoMountError("boom");
      mounted.push(spec);
      return mountDemo(target, spec, options);
    };
    const { element, stage } = stageIn(failsOnce);
    stage.render(lineSpec, light);
    stage.render(nominalBarSpec, light);
    const kept = element.querySelector(".demo-live");

    stage.replay();

    expect(mounted).toEqual([lineSpec, lineSpec]);
    const hosts = element.querySelectorAll(".demo-live");
    expect(hosts).toHaveLength(1);
    expect(hosts[0]).not.toBe(kept);
    expect(element).toHaveTextContent("A line");
  });

  it("rethrows an error that is not a DemoMountError", () => {
    const bug = new TypeError("a bug in the page");
    const { stage } = stageIn(() => {
      throw bug;
    });

    expect(() => stage.render(lineSpec, light)).toThrow(bug);
  });

  it("logs the error object and nothing from the spec", () => {
    const { stage, log, error, failNext } = failingStage();
    stage.render(lineSpec, light);
    failNext();
    const secret = { ...barSpec, chrome: { title: "CONFIDENTIAL-TITLE-5521" } } as VizSpec;

    const result = stage.render(secret, light);

    expect(log.mock.calls).toEqual([[error]]);
    expect(JSON.stringify(result.problem)).not.toContain("CONFIDENTIAL-TITLE-5521");
  });
});

describe("markStale", () => {
  it("sets data-stale on the stage and removes it again", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);

    stage.markStale(true);
    expect(element).toHaveAttribute("data-stale");

    stage.markStale(false);
    expect(element).not.toHaveAttribute("data-stale");
  });
});

describe("replay", () => {
  it("remounts the last good spec once, with the entrance on", () => {
    const entrances: boolean[] = [];
    const recording: typeof mountDemo = (target, spec, options) => {
      entrances.push(options.entrance);
      return mountDemo(target, spec, options);
    };
    const { element, stage } = stageIn(recording);
    stage.render(lineSpec, light);

    stage.replay();

    expect(entrances).toEqual([false, true]);
    expect(element.querySelectorAll(".demo-live")).toHaveLength(1);
    expect(element.querySelector("svg")).not.toBeNull();
  });

  it("does nothing before anything has rendered", () => {
    const { element, stage } = stageIn();

    stage.replay();

    expect(element.querySelector(".demo-live")).toBeNull();
  });
});

describe("showTemplates", () => {
  const templates: Template[] = [
    { id: "demo/one", title: "First template", text: '{"a":1}' },
    { id: "demo/two", title: "Second template", text: '{"b":2}' },
  ];

  it("renders one titled button per template and reports the one clicked", () => {
    const { element, stage } = stageIn();
    const onPick = vi.fn();

    stage.showTemplates(templates, onPick);

    const buttons = [...element.querySelectorAll<HTMLButtonElement>("button[data-template]")];
    expect(buttons.map((button) => button.dataset.template)).toEqual(["demo/one", "demo/two"]);
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      "First template",
      "Second template",
    ]);
    buttons[1]?.click();
    expect(onPick).toHaveBeenCalledExactlyOnceWith(templates[1]);
  });

  it("removes the live render it replaces", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);

    stage.showTemplates(templates, () => {});

    expect(element.querySelector("svg")).toBeNull();
    expect(element.querySelector(".demo-live")).toBeNull();
  });
});

describe("destroy", () => {
  it("removes the live render", () => {
    const { element, stage } = stageIn();
    stage.render(lineSpec, light);

    stage.destroy();

    expect(element.querySelector(".demo-live")).toBeNull();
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
