/**
 * Acceptance tests over the real build in dist/ for the demo figures: static SVGs in both themes, code tabs,
 * shared data blocks and files, placeholders for charts drawn in the browser, and the
 * controls fixture page.
 * `make build` runs them after `astro build`.
 */
import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { docsAreas } from "../src/config";
import { nationalCountyMap } from "../src/demos/maps/county-map";
import { getDemo } from "../src/demos/registry";
import type { EmbeddedDemoState } from "../src/lib/demo/markup";
import { setValueAt } from "../src/lib/demo/spec-path";
import {
  BAR,
  builtPages,
  docs,
  figureSharedRefs,
  freeClosedPages,
  GETTING_STARTED,
  MAX_VISUALIZATION_PAGE_BYTES,
  page,
  pagePath,
  read,
  sharedJson,
} from "./build.test-support";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

/**
 * Every distinct font-family a static SVG's text draws with. The build lifts a
 * family every node shares onto the root, so the root's own value counts when
 * the text inherits it.
 */
function fontFamilies(svg: Element): string[] {
  const declared = [...svg.querySelectorAll("[font-family]"), svg]
    .map((node) => node.getAttribute("font-family") ?? "")
    .filter((family) => family !== "");
  return [...new Set(declared)];
}

/** The static SVGs, in order, in the one stage `figure` must hold. */
function stageDrawings(figure: Element, label: string): Element[] {
  const stages = figure.querySelectorAll("[data-demo-stage]");
  expect(stages, `${label} stages`).toHaveLength(1);
  return [...(stages[0]?.querySelectorAll("svg.demo-static") ?? [])];
}

const themes = (drawings: Element[]) => drawings.map((svg) => svg.getAttribute("data-theme"));

describe("demos", () => {
  it("the bar page shows at least three demos, each with both static SVGs and five code tabs behind Show code", () => {
    const doc = page("dist", pagePath(BAR));
    const figures = [...doc.querySelectorAll(".demo[data-demo]")];
    expect(figures.length).toBeGreaterThanOrEqual(3);
    for (const figure of figures) {
      const id = figure.getAttribute("data-demo") ?? "";
      // The light then the dark drawing, and a second pair at phone size when the demo sets a phone height.
      const drawings = stageDrawings(figure, id);
      const pair = ["light", "dark"];
      expect(themes(drawings), id).toEqual(
        getDemo(id).phoneHeight === undefined ? pair : [...pair, ...pair],
      );
      const marks = drawings.map((svg) => svg.querySelectorAll(".oc-mark").length);
      expect(marks[0], `${id} draws marks`).toBeGreaterThan(0);
      expect(new Set(marks).size, `${id} draws the same marks in every drawing`).toBe(1);
      expect(
        JSON.parse(figure.querySelector("[data-demo-spec]")?.textContent ?? "null"),
        id,
      ).toBeTypeOf("object");
      const tabs = [...figure.querySelectorAll("[data-demo-tab]")].map((tab) =>
        tab.getAttribute("data-demo-tab"),
      );
      expect(tabs, id).toEqual(["spec", "react", "vue", "svelte", "vanilla"]);
      for (const tab of tabs) {
        expect(figure.querySelector(`[data-demo-panel="${tab}"]`), `${id} ${tab}`).not.toBeNull();
      }
      const code = figure.querySelector("[data-demo-code]");
      const toggle = figure.querySelector("button[data-demo-toggle]");
      expect(toggle?.textContent, id).toBe("Code");
      expect(toggle?.getAttribute("aria-controls"), id).toBe(code?.id);
      expect(toggle?.getAttribute("aria-expanded"), `${id} code starts closed`).toBe("false");
      expect(figure.querySelectorAll("button[data-demo-copy][hidden]"), id).toHaveLength(1);
      expect(figure.hasAttribute("data-demo-entrance"), `${id} plays its entrance`).toBe(true);
      expect(figure.querySelector("figcaption")?.textContent, id).toMatch(/Source: \S/);
    }
    // The gate runs in the head, before anything paints, so a restored open block never moves the page.
    const gate = [...doc.querySelectorAll("head script:not([src])")].find((script) =>
      script.textContent?.includes("data-demo-gate"),
    );
    expect(gate, "the demo gate script in the head").toBeDefined();
  });

  it("a json demo fence in repo Markdown becomes a demo figure", () => {
    const figures = page("dist", pagePath(GETTING_STARTED)).querySelectorAll(
      '.demo[data-demo^="fence-"]',
    );
    expect(figures.length).toBeGreaterThanOrEqual(1);
    // The page's fences are line charts, which draw a light and a dark static SVG.
    for (const figure of figures) {
      const id = figure.getAttribute("data-demo") ?? "";
      expect(themes(stageDrawings(figure, id)), id).toEqual(["light", "dark"]);
    }
  });

  it("every stage without a static SVG shows the demo's title and a drawn-in-the-browser line", async () => {
    const missing: string[] = [];
    let stages = 0;
    // The broken-demo fixture writes its figure by hand to test the failure state.
    for await (const { file, doc } of builtPages("dist", (file) => !file.includes("broken-demo"))) {
      for (const stage of doc.querySelectorAll("[data-demo-stage]")) {
        // A static chart is an inline SVG, a tile image, or a tile's fallback table.
        if (stage.querySelector(".demo-static, .tile-table")) continue;
        stages += 1;
        const text = stage.querySelector("p[data-demo-placeholder]")?.textContent ?? "";
        if (!/^\S.*\. This chart is drawn in the browser\.$/.test(text)) {
          missing.push(`${file}: ${stage.closest("[data-demo]")?.getAttribute("data-demo")}`);
        }
      }
    }
    expect(stages).toBeGreaterThan(0);
    expect(missing).toEqual([]);
  });

  it("writes each inline block once and resolves every shared reference to its block or hashed file", async () => {
    const problems: string[] = [];
    const files = new Map<string, string>();
    let references = 0;
    for await (const { file, doc } of builtPages("dist")) {
      const blocks = [...doc.querySelectorAll("script[data-demo-shared]")].map(
        (block) => block.getAttribute("data-demo-shared") ?? "",
      );
      const repeated = blocks.filter((hash, index) => blocks.indexOf(hash) !== index);
      if (repeated.length) problems.push(`${file}: blocks written twice: ${repeated.join(", ")}`);
      const refs = [...doc.querySelectorAll("script[data-demo-spec]")].flatMap(figureSharedRefs);
      for (const script of doc.querySelectorAll("script[data-demo-states]")) {
        const states: EmbeddedDemoState[] = JSON.parse(script.textContent ?? "[]");
        refs.push(...states.flatMap(({ shared }) => shared));
      }
      for (const { hash, url } of refs) {
        references += 1;
        if (url === undefined) {
          if (!blocks.includes(hash)) problems.push(`${file}: no block ${hash}`);
          continue;
        }
        if (url !== `/demo-data/${hash}.json` || !existsSync(join("dist", url))) {
          problems.push(`${file}: no shared file ${url}`);
          continue;
        }
        if (!files.has(url)) {
          const json = read("dist", url);
          JSON.parse(json);
          files.set(url, createHash("sha256").update(json).digest("hex").slice(0, 16));
          if (json.length < 30_000) problems.push(`${url}: shared file is under the threshold`);
        }
        if (files.get(url) !== hash) problems.push(`${file}: wrong hash at ${url}`);
      }
    }
    expect(references).toBeGreaterThan(0);
    expect(problems).toEqual([]);
  });

  it("ships the national county spec through shared files and keeps the full Markdown export", () => {
    const id = "maps/county-map";
    const doc = page("dist", pagePath(id));
    const figure = doc.querySelector(`[data-demo="${nationalCountyMap.id}"]`);
    const script = figure?.querySelector("[data-demo-spec]");
    const spec: unknown = JSON.parse(script?.textContent ?? "null");
    const refs = figureSharedRefs(script);
    expect(refs.filter(({ url }) => url).map(({ path }) => path)).toEqual([
      ["geo", "features"],
      ["geo", "detailLayers", 0, "features"],
      ["data"],
    ]);
    for (const ref of refs) setValueAt(spec, ref.path, JSON.parse(sharedJson("dist", doc, ref)));
    expect(spec).toEqual(nationalCountyMap.spec);
    expect(read("dist", `docs/${id}.md`)).toContain(
      JSON.stringify(nationalCountyMap.spec, null, 2),
    );
    expect(read("dist", "_headers")).toContain(
      "/demo-data/*\n  Cache-Control: public, max-age=31536000, immutable",
    );
  });

  it("every Visualizations page is at most 500 KB of HTML", () => {
    const sections: readonly string[] =
      docsAreas.find((area) => area.id === "visualizations")?.sections.map(({ id }) => id) ?? [];
    const pages = docs.filter(({ id }) => sections.includes(id.split("/")[0] ?? ""));
    expect(pages.map(({ id }) => id)).toContain(BAR);
    const oversized = pages
      .map(({ id }) => ({ id, bytes: statSync(join("dist", pagePath(id))).size }))
      .filter(({ bytes }) => bytes > MAX_VISUALIZATION_PAGE_BYTES);
    expect(oversized).toEqual([]);
  });

  it("a dense demo's Spec panel shows its first rows and counts the rest, writing the rows out once", () => {
    const doc = page("dist", pagePath("output/canvas"));
    const figure = doc.querySelector('.demo[data-demo="output/canvas-all-counties"]');
    const refs = figureSharedRefs(figure?.querySelector("[data-demo-spec]"));
    const dataRef = refs.find(({ path }) => path.join("/") === "data");
    if (!dataRef) throw new Error("The dense demo has no shared data reference.");
    expect(JSON.parse(sharedJson("dist", doc, dataRef))).toHaveLength(3108);
    const panel = figure?.querySelector('[data-demo-panel="spec"]');
    const shown = panel?.querySelector("pre")?.textContent ?? "";
    expect(shown).toContain("// … 3,102 more rows; Copy includes them");
    expect(shown.match(/"lon":/g)).toHaveLength(6);
    const template = panel?.querySelector("template[data-demo-copy-source]");
    expect(template?.getAttribute("data-demo-copy-fills")).toBe('[["data"]]');
    expect(template?.innerHTML ?? "").not.toContain('"lon":');
  });

  it.each([BAR, GETTING_STARTED])("%s repeats no element id", (id) => {
    const ids = [...page("dist", pagePath(id)).querySelectorAll("[id]")].map((node) => node.id);
    const repeated = ids.filter((value, index) => ids.indexOf(value) !== index);
    expect([...new Set(repeated)]).toEqual([]);
  });
});

describe("the controls fixture page", () => {
  const FIXTURE = "fixtures/controls/index.html";
  const demo = (id: string) => page("dist", FIXTURE).querySelector(`.demo[data-demo="${id}"]`);
  const staticSvgs = (id: string) => [...(demo(id)?.querySelectorAll("svg.demo-static") ?? [])];

  it("renders the own-theme demo's static SVGs in the broadsheet preset's family, not the site sans", () => {
    const svgs = staticSvgs("fixtures/own-theme");
    expect(svgs).toHaveLength(2);
    expect(demo("fixtures/own-theme")?.hasAttribute("data-demo-own-theme")).toBe(true);
    for (const svg of svgs) {
      const families = fontFamilies(svg);
      expect(families.length, svg.getAttribute("data-theme") ?? "").toBeGreaterThan(0);
      expect(families.every((family) => family.startsWith('"Inter Variable"'))).toBe(true);
    }
  });

  it("lays the compact demo out 360 wide and caps its stage there", () => {
    const svgs = staticSvgs("fixtures/compact");
    expect(svgs.map((svg) => svg.getAttribute("viewBox")?.split(" ")[2])).toEqual(["360", "360"]);
    expect(
      demo("fixtures/compact")?.querySelector("[data-demo-stage]")?.getAttribute("style"),
    ).toContain("--demo-width: 360px");
  });

  it("writes the host options on the spec script of a demo that sets a renderer", () => {
    const script = demo("fixtures/compact")?.querySelector("script[data-demo-spec]");
    expect(JSON.parse(script?.getAttribute("data-demo-mount") ?? "null")).toEqual({
      renderer: "svg",
    });
  });
});
