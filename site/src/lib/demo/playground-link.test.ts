// @vitest-environment node
/**
 * "Open in playground": the spec files the build writes for every demo and
 * published fence, and the link each demo figure carries to its file. The
 * endpoint runs for real over the registry and the repository's Markdown, and
 * fences go through the same Sätteri processor the docs use, so the ids the
 * figures carry and the files the build writes are compared as the build makes them.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createSatteriMarkdownProcessor, satteriHeadingIdsPlugin } from "@astrojs/markdown-satteri";
import type { VizSpec } from "@opendata-ai/openchart-core";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { fixtureBar } from "../../demos/fixtures/bar";
import { allDemos } from "../../demos/registry";
import { GET, getStaticPaths } from "../../pages/playground/specs/[...id].json";
import { checkSpec } from "../../scripts/playground/check-spec";
import { docsHastPlugins, docsShikiTransformers } from "../markdown";
import { repoDocsDir } from "../repo-docs";
import { type DemoFigure, demoFigureHtml } from "./figure";
import {
  exampleHref,
  fenceSpecs,
  fenceSpecsIn,
  hasPlaygroundSpec,
  MAX_PLAYGROUND_SPEC_BYTES,
  playgroundHref,
  playgroundSpecFiles,
} from "./playground-link";

const ORIGIN = "https://openchart.steamfield.io";

/** The built files, as the endpoint lists and serves them. */
async function builtSpecFiles(): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  for (const { params, props } of getStaticPaths()) {
    const response = await GET({ props } as Parameters<typeof GET>[0]);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    files.set(params.id, await response.text());
  }
  return files;
}

/** Renders Markdown through the docs processor and returns its demo figures. */
async function renderedFigures(markdown: string) {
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
  const doc = new new Window().DOMParser().parseFromString(code, "text/html");
  return [...doc.querySelectorAll(".demo[data-demo]")];
}

async function renderFigure(overrides: Partial<DemoFigure> = {}) {
  const html = await demoFigureHtml({
    id: fixtureBar.id,
    spec: fixtureBar.spec,
    title: fixtureBar.title,
    source: fixtureBar.source,
    height: 320,
    entrance: false,
    tabs: true,
    static: false,
    ...overrides,
  });
  const doc = new new Window().DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return doc.querySelector("div.demo");
}

/** The path the playground fetches for an href: `src` read the way load-source reads it, resolved on the site. */
function fetchedPath(href: string): string {
  const src = new URL(href, ORIGIN).searchParams.get("src") ?? "";
  return new URL(src, ORIGIN).pathname;
}

/** The endpoint param a fetched path lands on once the server decodes it. */
function paramFor(path: string): string {
  const match = /^\/playground\/specs\/(.+)\.json$/.exec(path);
  if (!match?.[1]) throw new Error(`${path} is not a playground spec path`);
  return match[1].split("/").map(decodeURIComponent).join("/");
}

describe("the playground spec files", () => {
  it("are written for every registry demo and every published fence, each the full spec that checkSpec accepts", async () => {
    const files = await builtSpecFiles();
    const expected = new Map<string, VizSpec>([
      ...allDemos().map((demo) => [demo.id, demo.spec] as const),
      ...fenceSpecs(),
    ]);
    expect(fenceSpecs().size).toBeGreaterThan(30);
    expect([...files.keys()].sort()).toEqual([...expected.keys()].sort());
    for (const [id, text] of files) {
      // Equal to the source spec: shared values (maps' topology, long row lists) are inline, not refs.
      expect(JSON.parse(text), id).toEqual(JSON.parse(JSON.stringify(expected.get(id))));
      expect(text).toBe(JSON.stringify(expected.get(id), null, 2));
      expect(checkSpec(text).problems, id).toEqual([]);
    }
  }, 120_000);

  it("are named by the id the fence plugin gives each figure in a real docs page", async () => {
    const markdown = readFileSync(join(repoDocsDir(), "accessibility.md"), "utf8");
    const figures = await renderedFigures(markdown);
    const files = await builtSpecFiles();
    expect(figures.length).toBeGreaterThan(0);
    for (const figure of figures) {
      const href = figure.querySelector("a[data-playground-link]")?.getAttribute("href") ?? "";
      expect(href).toBe(
        `/playground/?src=/playground/specs/${figure.getAttribute("data-demo")}.json&theme=site`,
      );
      expect(files.has(paramFor(fetchedPath(href)))).toBe(true);
    }
  }, 60_000);

  it("find fences the way the plugin reads them: in lists, after a longer example fence, and with CRLF line ends", async () => {
    const bar = JSON.stringify(fixtureBar.spec, null, 2);
    const indented = bar.replaceAll("\n", "\n   ");
    const markdown = [
      "Intro.",
      "",
      "````md",
      "```json demo",
      '{"not": "a demo"}',
      "```",
      "````",
      "",
      "1. A step:",
      "",
      `   \`\`\`json demo title="Step one"`,
      "",
      `   ${indented}`,
      "",
      "   ```",
      "",
      '```json title="demo"',
      "{}",
      "```",
    ].join("\r\n");
    const rendered = await renderedFigures(markdown);
    expect([...fenceSpecsIn(markdown).keys()]).toEqual(
      rendered.map((figure) => figure.getAttribute("data-demo")),
    );
    expect(rendered).toHaveLength(1);
  });
});

describe("the figure's Open in playground link", () => {
  it("opens the registry demo's file with the site theme when the figure lays the page theme over the spec", async () => {
    const figure = await renderFigure();
    const link = figure?.querySelector(".demo-toolbar-row a[data-playground-link]");
    expect(link?.textContent).toBe("Open in playground");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")?.split(" ")).toContain("noopener");
    expect(link?.getAttribute("href")).toBe(
      "/playground/?src=/playground/specs/fixtures/bar.json&theme=site",
    );
    // Code, then the link, then Copy: the link reads beside its neighbours in the row.
    expect([...(link?.parentElement?.children ?? [])].map((child) => child.textContent)).toEqual([
      "Code",
      "Open in playground",
      "Copy",
      "",
    ]);
    expect(link?.outerHTML.length).toBeLessThan(1024);
  });

  it.each([
    [{ pageTheme: false }, "/playground/?src=/playground/specs/fixtures/bar.json"],
    [
      { mount: { renderer: "canvas" as const } },
      "/playground/?src=/playground/specs/fixtures/bar.json&theme=site&renderer=canvas",
    ],
    [
      { mount: { renderer: "svg" as const } },
      "/playground/?src=/playground/specs/fixtures/bar.json&theme=site",
    ],
  ])("follows the figure's host options %j", async (overrides, href) => {
    const figure = await renderFigure(overrides);
    expect(figure?.querySelector("a[data-playground-link]")?.getAttribute("href")).toBe(href);
  });

  it("is left off a hero and off a fence the build writes no file for", async () => {
    expect(
      (await renderFigure({ hero: true }))?.querySelector("[data-playground-link]"),
    ).toBeNull();
    const unpublished = await renderFigure({ id: "fence-00000000" });
    expect(unpublished?.querySelector("[data-demo-copy]")).not.toBeNull();
    expect(unpublished?.querySelector("[data-playground-link]")).toBeNull();
  });

  it("reaches the right file for an id with characters unsafe in a path", () => {
    const id = "odd group/a b?c#d&e%f";
    const href = playgroundHref({ id, pageTheme: true });
    expect(new URL(href, ORIGIN).searchParams.get("theme")).toBe("site");
    expect(paramFor(fetchedPath(href))).toBe(id);
  });
});

it("leaves a valid example as plain code when the payload exceeds the share limit", async () => {
  const rows = Array.from({ length: 10000 }, (_, index) => ({
    region: String(index),
    orders: index,
  }));
  expect(await exampleHref({ ...fixtureBar.spec, data: rows })).toBeUndefined();
});

describe("a spec past the 5 MB limit", () => {
  const huge = {
    ...fixtureBar.spec,
    data: [{ label: "x".repeat(MAX_PLAYGROUND_SPEC_BYTES) }],
  } as VizSpec;

  it("gets no file and no link", async () => {
    expect(await exampleHref(huge)).toBeUndefined();
    const ids = playgroundSpecFiles([
      ["fixtures/huge", huge],
      ["fixtures/bar", fixtureBar.spec],
    ]).map(({ id }) => id);
    expect(ids).toContain("fixtures/bar");
    expect(ids).not.toContain("fixtures/huge");
    expect(hasPlaygroundSpec("fixtures/huge", huge)).toBe(false);
    expect(hasPlaygroundSpec("fixtures/bar", fixtureBar.spec)).toBe(true);
  });
});
