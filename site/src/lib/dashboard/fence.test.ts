// @vitest-environment node
/**
 * The `json dashboard` fence, rendered through the same Sätteri processor and
 * Shiki transformers the docs use, then read back as HTML.
 */
import { createSatteriMarkdownProcessor, satteriHeadingIdsPlugin } from "@astrojs/markdown-satteri";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { getDashboard } from "../../dashboards/registry";
import { docsHastPlugins, docsShikiTransformers } from "../markdown";
import { DASHBOARD_ATTR } from "./attrs";
import { DashboardFenceError, fenceDashboardId } from "./fence";

async function render(markdown: string) {
  const processor = await createSatteriMarkdownProcessor({
    hastPlugins: [satteriHeadingIdsPlugin(), ...docsHastPlugins],
    syntaxHighlight: "shiki",
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
      transformers: docsShikiTransformers,
    },
  });
  const { code } = await processor.render(markdown);
  return new new Window().DOMParser().parseFromString(code, "text/html");
}

const fence = (body: string, info = "json dashboard") => `\`\`\`${info}\n${body}\n\`\`\`\n`;

describe("a json dashboard fence", () => {
  it("becomes the dashboard figure, drawn from its first state", async () => {
    const doc = await render(fence('{ "dashboard": "saas-overview" }'));
    const root = doc.querySelector(`[${DASHBOARD_ATTR.root}="saas-overview"]`);
    if (!root) throw new Error("No saas-overview dashboard in the page");
    expect(doc.querySelector("pre")).toBeNull();
    const def = getDashboard("saas-overview");
    const tiles = def.tiles(def.initial());
    const rendered = [...root.querySelectorAll(`[${DASHBOARD_ATTR.tile}]`)];
    expect(rendered.map((tile) => tile.getAttribute(DASHBOARD_ATTR.tile))).toEqual(
      tiles.map((tile) => tile.id),
    );
    const mrr = tiles.find((tile) => tile.id === "mrr");
    expect(
      root.querySelector(`[${DASHBOARD_ATTR.tile}="mrr"] [${DASHBOARD_ATTR.value}]`)?.textContent,
    ).toBe(mrr?.kind === "stat" ? mrr.value : undefined);
  });

  it("draws every chart in both themes for readers without JavaScript", async () => {
    const doc = await render(fence('{ "dashboard": "ops-board" }'));
    for (const box of doc.querySelectorAll(`[${DASHBOARD_ATTR.chart}]`)) {
      const themes = [...box.querySelectorAll("svg.demo-static")].map((svg) =>
        svg.getAttribute("data-theme"),
      );
      expect(themes).toEqual(["light", "dark"]);
    }
  });

  it("ships the Pause button hidden until the page script wires it", async () => {
    const doc = await render(fence('{ "dashboard": "ops-board" }'));
    const toggle = doc.querySelector(`[${DASHBOARD_ATTR.toggle}]`);
    expect(toggle?.hasAttribute("hidden")).toBe(true);
    expect(toggle?.getAttribute("aria-pressed")).toBe("false");
  });

  it("leaves a plain json fence as code", async () => {
    const doc = await render(fence('{ "dashboard": "ops-board" }', "json"));
    expect(doc.querySelector(`[${DASHBOARD_ATTR.root}]`)).toBeNull();
    expect(doc.querySelector("pre")).not.toBeNull();
  });

  it("fails the build naming the dashboards it knows when the id is unknown", async () => {
    await expect(render(fence('{ "dashboard": "nope" }'))).rejects.toThrow(
      /Dashboard fence .*No dashboard "nope". Known dashboards: ops-board, saas-overview/,
    );
  });
});

describe("fenceDashboardId", () => {
  it("reads the id", () => {
    expect(fenceDashboardId('{ "dashboard": "ops-board" }', "in a.md")).toBe("ops-board");
  });

  it.each([
    ["broken JSON", "{ dashboard", /in a.md is not valid JSON/],
    ["no dashboard key", '{ "demo": "x" }', /in a.md must hold \{ "dashboard": "<id>" \}/],
    ["an empty id", '{ "dashboard": "" }', /must hold/],
  ])("rejects %s", (_, body, message) => {
    expect(() => fenceDashboardId(body, "in a.md")).toThrow(DashboardFenceError);
    expect(() => fenceDashboardId(body, "in a.md")).toThrow(message);
  });
});
