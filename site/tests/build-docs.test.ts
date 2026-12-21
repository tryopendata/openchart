/**
 * Acceptance tests over the real build in dist/ for the docs pages: navigation, metadata and exports for every
 * published page, and the content rules of the catalog, guide and reference pages. The page
 * list comes from src/content/docs and the repository's docs/, not from the build.
 * `make build` runs them after `astro build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { irsStateFlows } from "@datasets/irs-state-flows";
import { afterEach, describe, expect, it } from "vitest";
import { docsAreas, site } from "../src/config";
import { coloredFlows } from "../src/demos/maps/flow-color";
import { greatCircleFlows } from "../src/demos/maps/flow-great-circle";
import {
  absolute,
  BAR,
  builtPages,
  catalogFigures,
  docs,
  freeClosedPages,
  GETTING_STARTED,
  longParagraphs,
  MAX_VISUALIZATION_PAGE_BYTES,
  page,
  pagePath,
  read,
  repeatedHeadings,
  sectionsOf,
} from "./build.test-support";
import { catalogPageIds } from "./catalog-pages";
import { catalogReference, docsPageList } from "./docs-pages";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

const sourceById = new Map(docs.map((doc) => [doc.id, doc]));

/** The marker phase 4 left in a page's source until the page was written; none may remain. */
const STUB_MARKER = "phase-4-stub";

const BUILDING_BLOCK_SECTIONS = sectionsOf("building-blocks");
const GUIDE_SECTIONS = sectionsOf("guides");

/** The h1 lines of a Markdown text, skipping fenced code, where `# ` starts a shell comment. */
function markdownH1s(markdown: string): string[] {
  let fenced = false;
  return markdown.split("\n").filter((line) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    return !fenced && line.startsWith("# ");
  });
}

/** The docs prose of a page: the article body the content rules read. */
const proseOf = (doc: Document) => doc.querySelector("article .docs-prose");

/** Paragraphs and h2s among the prose's top-level elements before the first demo. */
function leadBeforeFirstDemo(doc: Document): { paragraphs: number; headings: number } {
  const prose = proseOf(doc);
  const firstDemo = prose?.querySelector(".demo[data-demo]");
  const lead = { paragraphs: 0, headings: 0 };
  if (!prose || !firstDemo) return { paragraphs: Number.POSITIVE_INFINITY, headings: 0 };
  for (const child of prose.children) {
    if (child === firstDemo || child.contains(firstDemo)) break;
    if (child.tagName === "P") lead.paragraphs += 1;
    if (child.tagName === "H2") lead.headings += 1;
  }
  return lead;
}

/** Figures whose caption lacks a source, or cites illustrative data when that is not allowed. */
function unsourcedFigures(
  figures: Element[],
  { allowIllustrative }: { allowIllustrative: boolean },
) {
  return figures
    .map((figure) => ({
      id: figure.getAttribute("data-demo") ?? "",
      caption: figure.querySelector("figcaption")?.textContent ?? "",
    }))
    .filter(
      ({ caption }) =>
        !/Source: \S/.test(caption) ||
        (!allowIllustrative && caption.includes("Illustrative data")),
    )
    .map(({ id, caption }) => `${id}: "${caption}"`);
}

/** The docs areas the page's prose links into, one entry per link. */
function linkedAreas(doc: Document): string[] {
  return [...(proseOf(doc)?.querySelectorAll('a[href^="/docs/"]') ?? [])].map((link) => {
    const section = (link.getAttribute("href") ?? "").split("/")[2] ?? "";
    return docsAreas.find((area) => sectionsOf(area.id).includes(section))?.id ?? "";
  });
}

describe("the page set", () => {
  it("includes the first catalog page and the first guide", () => {
    expect(docs.map(({ id }) => id)).toEqual(expect.arrayContaining([BAR, GETTING_STARTED]));
  });
});

describe("docs navigation", () => {
  it("the sidebar lists the current area only", () => {
    const sidebar = page("dist", pagePath(BAR)).querySelector('nav[aria-label="Docs"]');
    expect(sidebar?.querySelector(`a[href="/docs/${BAR}/"]`)).not.toBeNull();
    expect(sidebar?.querySelector(`a[href="/docs/${GETTING_STARTED}/"]`)).toBeNull();
  });

  it.each([
    [BAR, "Visualizations"],
    ["get-started/introduction", "Guides"],
    ["the-spec/anatomy", "Building blocks"],
    ["spec/overview", "Reference"],
  ])("the area switcher on %s lists the four areas in order and marks %s", (id, current) => {
    const areas = [
      ...page("dist", pagePath(id)).querySelectorAll('nav[aria-label="Docs areas"] a'),
    ];
    expect(areas.map((area) => area.textContent?.trim())).toEqual([
      "Guides",
      "Visualizations",
      "Building blocks",
      "Reference",
    ]);
    expect(
      areas.find((area) => area.getAttribute("aria-current") === "page")?.textContent?.trim(),
    ).toBe(current);
  });

  it("repo Markdown renders one h1, its title, and highlighted code", () => {
    const guide = page("dist", pagePath(GETTING_STARTED));
    expect(guide.querySelectorAll("h1").length).toBe(1);
    expect(read("dist", pagePath(GETTING_STARTED))).toMatch(/--shiki-dark:/);
  });
});

describe("docs pages", () => {
  it.each(docs)("$id renders its metadata, sidebar entry and exports", ({ id, title }) => {
    const doc = page("dist", pagePath(id));
    const href = `/docs/${id}/`;
    expect(doc.querySelector("h1")?.textContent).toBe(title);
    expect(doc.querySelector('meta[name="description"]')?.getAttribute("content")).toBeTruthy();
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(absolute(href));
    expect(doc.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe(
      absolute(`/og/docs/${id}.png`),
    );
    expect(
      doc.querySelector('link[rel="alternate"][type="text/markdown"]')?.getAttribute("href"),
    ).toBe(`/docs/${id}.md`);
    expect(
      doc.querySelector('nav[aria-label="Docs"] a[aria-current="page"]')?.getAttribute("href"),
    ).toBe(href);
    const markdown = read("dist", `docs/${id}.md`);
    expect(markdown.startsWith(`# ${title}\n`)).toBe(true);
    expect(markdownH1s(markdown), "h1s in the Markdown export").toEqual([`# ${title}`]);
    expect(markdown).not.toContain(STUB_MARKER);
    expect(read("dist", "llms.txt")).toContain(absolute(`/docs/${id}.md`));
    expect(read("dist", "llms-full.txt")).toContain(`# ${title}\n`);
    expect(read("dist", "sitemap-0.xml")).toContain(`<loc>${absolute(href)}</loc>`);
    const png = readFileSync(`dist/og/docs/${id}.png`);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
  });

  it("links the guides heading directly to Getting started without a second introduction", () => {
    const home = page("dist", "docs/index.html");
    const heading = home.querySelector("h2#area-guides");
    expect(heading?.textContent?.trim()).toBe("Getting started");
    expect(heading?.querySelector("a")?.getAttribute("href")).toBe(`/docs/${GETTING_STARTED}/`);
    expect(home.querySelector("main")?.textContent).not.toContain(
      "Install it, wire it to your framework, or hand it to a coding agent.",
    );
  });

  it("opens the docs home spec in its own playground tab", () => {
    const home = page("dist", "docs/index.html");
    const link = home.querySelector("[data-docs-home-spec] a[data-playground-link]");
    expect(link?.getAttribute("href")).toBe(
      "/playground/?src=/playground/specs/docs-home/lead.json&theme=site",
    );
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")?.split(" ")).toContain("noopener");
  });

  it("lists every page on the docs home", () => {
    const home = page("dist", "docs/index.html");
    for (const { id } of docs) {
      expect(home.querySelector(`main a[href="/docs/${id}/"]`), id).not.toBeNull();
    }
  });
});

describe("the visualization catalog", () => {
  const WORD_LIMIT = 90;
  const built = (id: string) => existsSync(join("dist", pagePath(id)));

  it("builds every page in the catalog list", () => {
    expect(catalogPageIds.filter((id) => !built(id))).toEqual([]);
  });

  it("exports the flow map's sources, alternate color channels, update, and diagnostics", () => {
    const markdown = read("dist", "docs/maps/flow-map.md");
    expect.soft(markdown).toContain(irsStateFlows.url);
    expect.soft(markdown).toContain(greatCircleFlows.source.url);
    expect.soft(markdown).toContain("from 1 to 10 px");
    const channels = Array.from(
      markdown.matchAll(/^```json title="flow-color-by-\w+"\n([\s\S]*?)^```$/gm),
      ([, json = ""]) => JSON.parse(json),
    );
    const states = coloredFlows.controls?.states?.others ?? [];
    expect.soft(channels).toEqual(
      states.map(({ spec }) => ({
        color: "type" in spec && spec.type === "map" ? spec.lines?.color : undefined,
      })),
    );
    expect.soft(markdown).toContain("map.update(");
    expect.soft(markdown).toContain("map.layout.warnings");
  });

  it.each(catalogPageIds.filter(built))("%s shows at least three sourced demos", (id) => {
    const figures = catalogFigures(page("dist", pagePath(id)), id);
    for (const figure of figures) {
      const demo = figure.getAttribute("data-demo") ?? "";
      expect(figure.querySelector("figcaption")?.textContent ?? "", demo).toMatch(/Source: \S/);
    }
  });

  it.each(catalogPageIds.filter(built))("%s reads tightly and links onward", (id) => {
    const article = page("dist", pagePath(id)).querySelector("article");
    const section = id.split("/")[0];
    const long = [...(article?.querySelectorAll(".docs-prose > p") ?? [])]
      .map((paragraph) => (paragraph.textContent ?? "").trim())
      .filter((text) => text.split(/\s+/).length > WORD_LIMIT);
    expect(long).toEqual([]);
    const headings = [...(article?.querySelectorAll("h2, h3") ?? [])].map((heading) =>
      (heading.textContent ?? "").trim(),
    );
    expect(headings.filter((text, index) => headings.indexOf(text) !== index)).toEqual([]);
    const elsewhere = [...(article?.querySelectorAll('.docs-prose a[href^="/docs/"]') ?? [])]
      .map((link) => link.getAttribute("href") ?? "")
      .filter((href) => !href.startsWith(`/docs/${section}/`));
    expect(elsewhere.length, "links to a page in another section").toBeGreaterThanOrEqual(1);
  });
});

describe("the phase 4 pages", () => {
  it.each(docsPageList)("$id is built with its manifest title as the h1", ({ id, title }) => {
    expect(existsSync(join("dist", pagePath(id))), id).toBe(true);
    expect(page("dist", pagePath(id)).querySelector("h1")?.textContent).toBe(title);
  });

  it("finds a source file for every manifest page", () => {
    expect(docsPageList.filter(({ id }) => !sourceById.has(id)).map(({ id }) => id)).toEqual([]);
  });

  it.each(docsPageList.filter(({ section }) => BUILDING_BLOCK_SECTIONS.includes(section)))(
    "$id meets the building-block rules",
    ({ id, minDemos }) => {
      const doc = page("dist", pagePath(id));
      const figures = [...doc.querySelectorAll(".demo[data-demo]")];
      expect(figures.length, "demo figures").toBeGreaterThanOrEqual(minDemos);
      const lead = leadBeforeFirstDemo(doc);
      expect(lead.headings, "h2s before the first demo").toBe(0);
      expect(lead.paragraphs, "paragraphs before the first demo").toBeLessThanOrEqual(1);
      expect(unsourcedFigures(figures, { allowIllustrative: false })).toEqual([]);
      expect(longParagraphs(doc)).toEqual([]);
      expect(repeatedHeadings(doc)).toEqual([]);
      const areas = linkedAreas(doc);
      expect(areas, "links to a Visualizations page").toContain("visualizations");
      expect(areas, "links to a Reference page").toContain("reference");
      expect(statSync(join("dist", pagePath(id))).size).toBeLessThanOrEqual(
        MAX_VISUALIZATION_PAGE_BYTES,
      );
    },
  );

  it.each(
    docsPageList.filter(
      ({ section, minDemos }) => GUIDE_SECTIONS.includes(section) && minDemos > 0,
    ),
  )("$id shows its minimum of sourced demos", ({ id, minDemos }) => {
    const figures = [...page("dist", pagePath(id)).querySelectorAll(".demo[data-demo]")];
    expect(figures.length, "demo figures").toBeGreaterThanOrEqual(minDemos);
    // The tutorial's toy data must match the four framework examples beside it.
    const allowIllustrative = id === GETTING_STARTED;
    expect(unsourcedFigures(figures, { allowIllustrative })).toEqual([]);
  });

  it("get-started/introduction reads tightly", () => {
    const doc = page("dist", pagePath("get-started/introduction"));
    expect(longParagraphs(doc)).toEqual([]);
    expect(
      unsourcedFigures([...doc.querySelectorAll(".demo[data-demo]")], {
        allowIllustrative: false,
      }),
    ).toEqual([]);
  });

  it.each(docsPageList.filter(({ section }) => section === "spec"))(
    "$id links to a Building-blocks or Visualizations page",
    ({ id }) => {
      const areas = linkedAreas(page("dist", pagePath(id)));
      expect(areas.some((area) => area === "building-blocks" || area === "visualizations")).toBe(
        true,
      );
    },
  );

  it.each(Object.entries(catalogReference))("%s links to its reference page, %s", (id, ref) => {
    const prose = page("dist", pagePath(id)).querySelectorAll('.docs-prose a[href^="/docs/"]');
    const hrefs = [...prose].map((link) => link.getAttribute("href") ?? "");
    expect(hrefs.filter((href) => href.startsWith(`/docs/${ref}/`))).not.toEqual([]);
  });

  it("no source file under docs/ or src/content still carries the stub marker", () => {
    const sources = [resolve("../docs"), resolve("src/content")].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .map((file) => join(dir, file))
        .filter((file) => statSync(file).isFile()),
    );
    expect(sources.length).toBeGreaterThan(50);
    expect(sources.filter((file) => readFileSync(file, "utf8").includes(STUB_MARKER))).toEqual([]);
  });
});

describe("links out of the docs", () => {
  it("no docs page links to the Ladle gallery", async () => {
    const ladle: string[] = [];
    for await (const { file, doc } of builtPages("dist", (file) => file.startsWith("docs"))) {
      for (const link of doc.querySelectorAll('a[href*="tryopendata.github.io/openchart"]')) {
        ladle.push(`${file}: ${link.getAttribute("href")}`);
      }
    }
    expect(ladle).toEqual([]);
  });

  it("no page links to a published docs file on GitHub instead of its page", async () => {
    const published = new Set(
      docs
        .filter(({ file }) => file.startsWith("../docs/"))
        .map(({ file }) => file.slice("../docs/".length)),
    );
    expect(published.size).toBeGreaterThan(20);
    const blob = `${site.repo}/blob/main/docs/`;
    const onGitHub: string[] = [];
    for await (const { file, doc } of builtPages("dist")) {
      const hrefs = [...doc.querySelectorAll(`a[href^="${blob}"]`)]
        .map((link) => link.getAttribute("href") ?? "")
        .filter((href) => published.has(href.slice(blob.length).split("#")[0] ?? ""));
      onGitHub.push(...hrefs.map((href) => `${file}: ${href}`));
    }
    expect(onGitHub).toEqual([]);
  });
});
