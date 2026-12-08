/** The stage mounts real specs with the real mountDemo; only the failure case injects a mount. */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { within } from "@testing-library/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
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

function stageIn(mount?: typeof mountDemo, log?: (error: unknown) => void) {
  const element = document.createElement("div");
  document.body.append(element);
  const stage = createStage(element, mount, log);
  stages.push(stage);
  return { element, stage };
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

  it("collects a compile warning on every render of the same spec", () => {
    const warned = { ...lineSpec, labels: { highlightedOnly: true } } as unknown as VizSpec;
    const { stage } = stageIn();
    vi.spyOn(console, "warn").mockImplementation(() => {});

    const first = stage.render(warned, light);
    const second = stage.render(warned, light);

    for (const { warnings } of [first, second]) {
      expect(warnings.map((warning) => warning.message).join("\n")).toContain(
        "highlightedOnly has no effect",
      );
      expect(warnings.every((warning) => warning.severity === "warning")).toBe(true);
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

  it("returns a MOUNT_FAILED problem with a prefilled issue link and keeps the previous render", () => {
    const { element, stage, failNext } = failingStage();
    stage.render(lineSpec, light);
    const previous = element.querySelector(".demo-live");
    expect(previous).not.toBeNull();
    failNext();

    const result = stage.render(barSpec, light);

    expect(result.problem?.code).toBe("MOUNT_FAILED");
    expect(result.problem?.severity).toBe("error");
    const href = new URL(result.problem?.link?.href ?? "not a url");
    expect(href.hostname).toBe("github.com");
    expect(href.pathname).toMatch(/\/issues\/new$/);
    expect(element.contains(previous)).toBe(true);
    expect(element.querySelector("svg")).not.toBeNull();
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
