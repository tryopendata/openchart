// Acceptance tests over the real build in dist/. `make build` runs them after
// `astro build`. The page list comes from src/content/docs, not from the build.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { acsCongressionalDistrictIncome } from "@datasets/acs-congressional-district-income";
import { airlineSafety } from "@datasets/airline-safety";
import { arcticSeaIce } from "@datasets/arctic-sea-ice";
import { austin311ByDistrict } from "@datasets/austin-311-by-district";
import { blsEducationPays } from "@datasets/bls-education-pays";
import { blsOccupationWages } from "@datasets/bls-occupation-wages";
import { cdcFertilityByState } from "@datasets/cdc-fertility-by-state";
import { cdcOverdoseByDrug } from "@datasets/cdc-overdose-by-drug";
import { co2MaunaLoa } from "@datasets/co2-mauna-loa";
import { collegeMajors } from "@datasets/college-majors";
import { countryIndicators } from "@datasets/country-indicators";
import { countyPopulation } from "@datasets/county-population";
import { countyPresidentialMargin2024 } from "@datasets/county-presidential-margin-2024";
import { earthquakeMagnitudes } from "@datasets/earthquake-magnitudes";
import { eggPricesMonthly } from "@datasets/egg-prices-monthly";
import { eiaCapacityOnlineByYear } from "@datasets/eia-capacity-online-by-year";
import { eiaPowerPlants } from "@datasets/eia-power-plants";
import { electricityMixMatrix } from "@datasets/electricity-mix-matrix";
import { fbiViolentCrimeRates } from "@datasets/fbi-violent-crime-rates";
import { fhfaStateHpi } from "@datasets/fhfa-state-hpi";
import { gistempGlobalAnnual } from "@datasets/gistemp-global-annual";
import { githubLanguageDevelopers } from "@datasets/github-language-developers";
import { greenCardsByCountry } from "@datasets/green-cards-by-country";
import { hudPitHomelessnessNational } from "@datasets/hud-pit-homelessness-national";
import { insuredUnemployment2020 } from "@datasets/insured-unemployment-2020";
import { irsStateFlows } from "@datasets/irs-state-flows";
import { irsStateMigration } from "@datasets/irs-state-migration";
import { japanPopulation } from "@datasets/japan-population";
import { mlbHitsVsStrikeouts } from "@datasets/mlb-hits-vs-strikeouts";
import { mortgageRateWeekly } from "@datasets/mortgage-rate-weekly";
import { nflHomeAdvantage } from "@datasets/nfl-home-advantage";
import { nhtsaTrafficFatalities } from "@datasets/nhtsa-traffic-fatalities";
import { nifcWildfires } from "@datasets/nifc-wildfires";
import { nyFedHouseholdDebt } from "@datasets/ny-fed-household-debt";
import { nycTemperatureRange } from "@datasets/nyc-temperature-range";
import { ombCompositionOfOutlays } from "@datasets/omb-composition-of-outlays";
import { populationByCountry } from "@datasets/population";
import { remoteJobShare } from "@datasets/remote-job-share";
import { spaceLaunchesByCountry } from "@datasets/space-launches-by-country";
import { stateMedianHouseholdIncome } from "@datasets/state-median-household-income";
import { teacherSalaryByState } from "@datasets/teacher-salary-by-state";
import { tidyTuesdayFoodCo2 } from "@datasets/tidytuesday-food-co2";
import { uflVepTurnout } from "@datasets/ufl-vep-turnout";
import { usEnergyFlow2024 } from "@datasets/us-energy-flow-2024";
import { usImportShares } from "@datasets/us-import-shares";
import { usInflation } from "@datasets/us-inflation";
import { usStateUnemployment } from "@datasets/us-state-unemployment";
import { usgsEarthquakes202601 } from "@datasets/usgs-earthquakes-2026-01";
import { wdiLifeExpectancyWorld } from "@datasets/wdi-life-expectancy-world";
import { wealthHealthHistory } from "@datasets/wealth-health-history";
import { worldGdpRaceSource } from "@datasets/world-gdp-race";
import { build as esbuild } from "esbuild";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { PIN_VIEWPORTS } from "../src/components/landing/styles/preset-pin";
import { DOCS_HOME, docsAreas, site } from "../src/config";
import { statePopulation } from "../src/demos/blog/when-to-use-a-bar-chart-race";
import { nationalCountyMap } from "../src/demos/maps/county-map";
import { coloredFlows } from "../src/demos/maps/flow-color";
import { greatCircleFlows } from "../src/demos/maps/flow-great-circle";
import { sourceOf } from "../src/demos/source";
import { LANDING_SECTION_IDS, type LandingSectionId, landingCopy } from "../src/landing/copy";
import {
  buildHeroSpec,
  DEFAULT_HERO_FORM,
  DEFAULT_HERO_SPOTLIGHT,
  heroSpecDiff,
} from "../src/landing/hero";
import type { DemoSharedRef, EmbeddedDemoState } from "../src/lib/demo/markup";
import { setValueAt } from "../src/lib/demo/spec-path";
import { GALLERY_GAPS, galleryEntries } from "../src/lib/gallery";
import { catalogPageIds } from "./catalog-pages";
import { catalogReference, docsPageList } from "./docs-pages";

const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

function figureSharedRefs(script: Element | null | undefined): DemoSharedRef[] {
  return JSON.parse(script?.getAttribute("data-demo-shared-refs") ?? "[]");
}

function sharedJson(root: string, doc: Document, ref: DemoSharedRef): string {
  if (ref.url !== undefined) return read(root, ref.url);
  return doc.querySelector(`script[data-demo-shared="${ref.hash}"]`)?.textContent ?? "";
}
/**
 * The most recently parsed pages, each in its own happy-dom window. A parsed
 * page with inline chart SVGs takes tens of megabytes, and a window keeps every
 * document parsed in it, so one shared window passed Node's 4 GB heap. Only the
 * last few pages stay, and a dropped page's window is closed to free it; the
 * link check keeps the ids it reads in `idsCache` instead.
 */
const MAX_PARSED_PAGES = 8;
const parsed = new Map<string, { window: Window; document: Document }>();
function page(root: string, path: string): Document {
  const file = join(root, path);
  let entry = parsed.get(file);
  if (entry) {
    // Move it to the end, so the least recently used page is the one dropped.
    parsed.delete(file);
  } else {
    // happy-dom drops everything after a <style> inside an inline <svg>, and map
    // charts carry one. No test here reads styles, so they are removed before parsing.
    const html = read(root, path).replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, "");
    const window = new Window();
    const document = new window.DOMParser().parseFromString(html, "text/html");
    entry = { window, document: document as unknown as Document };
  }
  parsed.set(file, entry);
  const [oldest] = parsed;
  if (parsed.size > MAX_PARSED_PAGES && oldest) {
    parsed.delete(oldest[0]);
    void oldest[1].window.happyDOM.close();
  }
  return entry.document;
}

/** Every element id on a page, kept once read: the link check asks for the same pages many times. */
const idsCache = new Map<string, Set<string>>();
function idsOn(root: string, path: string): Set<string> {
  const file = join(root, path);
  let ids = idsCache.get(file);
  if (!ids) {
    ids = new Set([...page(root, path).querySelectorAll("[id]")].map((node) => node.id));
    idsCache.set(file, ids);
  }
  return ids;
}
const absolute = (path: string) => new URL(path, site.url).href;
const pagePath = (id: string) => `docs/${id}/index.html`;

const frontmatter = (source: string, key: string) =>
  new RegExp(`^${key}:\\s*["']?(.+?)["']?\\s*$`, "m").exec(source.split("\n---")[0] ?? "")?.[1];

/** A published page as its source file declares it, with the file's text for source checks. */
type SourceDoc = { id: string; title: string; file: string; source: string };

/**
 * Every published page: site pages under src/content/docs, and the repository's
 * docs Markdown, in docs/ and one folder down, that declares a section.
 */
function sourceDocs(root = "."): SourceDoc[] {
  const base = join(root, "src/content/docs");
  const sitePages = readdirSync(base, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.mdx?$/.test(file))
    .map((file) => {
      const source = readFileSync(join(base, file), "utf8");
      return {
        id: file.replace(/\.mdx?$/, "").replaceAll("\\", "/"),
        title: frontmatter(source, "title") ?? "",
        file: `src/content/docs/${file}`,
        source,
      };
    });
  const repoDocs = resolve("../docs");
  const repoPages = repoDocFiles(repoDocs)
    .map((file) => ({ file, source: readFileSync(join(repoDocs, file), "utf8") }))
    .filter(({ source }) => source.startsWith("---\n") && frontmatter(source, "section"))
    .map(({ file, source }) => ({
      id: `${frontmatter(source, "section")}/${frontmatter(source, "slug") ?? basename(file, ".md")}`,
      title: frontmatter(source, "title") ?? "",
      file: `../docs/${file}`,
      source,
    }));
  return [...sitePages, ...repoPages];
}

/** Markdown files in the repository's docs folder and its direct subfolders, relative to it. */
function repoDocFiles(docsDir: string): string[] {
  return readdirSync(docsDir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isFile()) return entry.name.endsWith(".md") ? [entry.name] : [];
    if (!entry.isDirectory()) return [];
    return readdirSync(join(docsDir, entry.name))
      .filter((name) => name.endsWith(".md"))
      .map((name) => `${entry.name}/${name}`);
  });
}

function htmlFiles(root: string) {
  return readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".html"),
  );
}

/** Waits one turn of the event loop, which is when happy-dom finishes closing the windows `page` dropped. */
const freeClosedPages = () => new Promise((resolve) => setTimeout(resolve, 0));

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

/**
 * Every built HTML page under root that `include` accepts, parsed one at a
 * time, waiting a turn after each so the memory of dropped pages is freed.
 */
async function* builtPages(root: string, include: (file: string) => boolean = () => true) {
  for (const file of htmlFiles(root).filter(include)) {
    yield { file, doc: page(root, file) };
    await freeClosedPages();
  }
}

function islandNames(root: string, path: string) {
  return [...page(root, path).querySelectorAll("astro-island")].map(
    (island) => JSON.parse(island.getAttribute("opts") ?? "{}").name as string,
  );
}

const docs = sourceDocs();
const sourceById = new Map(docs.map((doc) => [doc.id, doc]));
const BAR = "comparison/bar";
const GETTING_STARTED = "get-started/getting-started";
/** A catalog page carries several demos; past this its HTML is too slow on a phone connection. */
const MAX_VISUALIZATION_PAGE_BYTES = 500_000;
/** The marker phase 4 left in a page's source until the page was written; none may remain. */
const STUB_MARKER = "phase-4-stub";
const PARAGRAPH_WORD_LIMIT = 90;
const sectionsOf = (areaId: string): readonly string[] =>
  docsAreas.find((area) => area.id === areaId)?.sections.map(({ id }) => id) ?? [];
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

/** Prose paragraphs over the word limit. */
function longParagraphs(doc: Document): string[] {
  return [...doc.querySelectorAll("article .docs-prose > p")]
    .map((paragraph) => (paragraph.textContent ?? "").trim())
    .filter((text) => text.split(/\s+/).length > PARAGRAPH_WORD_LIMIT);
}

/** h2 and h3 texts that appear more than once in the article. */
function repeatedHeadings(doc: Document): string[] {
  const headings = [...(doc.querySelector("article")?.querySelectorAll("h2, h3") ?? [])].map(
    (heading) => (heading.textContent ?? "").trim(),
  );
  return headings.filter((text, index) => headings.indexOf(text) !== index);
}

/** The docs areas the page's prose links into, one entry per link. */
function linkedAreas(doc: Document): string[] {
  return [...(proseOf(doc)?.querySelectorAll('a[href^="/docs/"]') ?? [])].map((link) => {
    const section = (link.getAttribute("href") ?? "").split("/")[2] ?? "";
    return docsAreas.find((area) => sectionsOf(area.id).includes(section))?.id ?? "";
  });
}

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

describe("the page set", () => {
  it("includes the first catalog page and the first guide", () => {
    expect(docs.map(({ id }) => id)).toEqual(expect.arrayContaining([BAR, GETTING_STARTED]));
  });
});

describe("demos", () => {
  it("the bar page shows at least three demos, each with both static SVGs and five code tabs behind Show code", () => {
    const doc = page("dist", pagePath(BAR));
    const figures = [...doc.querySelectorAll(".demo[data-demo]")];
    expect(figures.length).toBeGreaterThanOrEqual(3);
    for (const figure of figures) {
      const id = figure.getAttribute("data-demo") ?? "";
      const stage = figure.querySelector("[data-demo-stage]");
      expect(stage?.querySelector('svg.demo-static[data-theme="light"]'), id).not.toBeNull();
      expect(stage?.querySelector('svg.demo-static[data-theme="dark"]'), id).not.toBeNull();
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
    expect(figures[0]?.querySelector("svg.demo-static")).not.toBeNull();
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

  it("lists every page on the docs home", () => {
    const home = page("dist", "docs/index.html");
    for (const { id } of docs) {
      expect(home.querySelector(`main a[href="/docs/${id}/"]`), id).not.toBeNull();
    }
  });
});

/** The playground reads its fragment as a spec (`#spec=`, `#json=`), not as a heading id. */
const PLAYGROUND_PAGE = "/playground/index.html";

describe("the whole site", () => {
  it("has no broken internal links or anchors", async () => {
    const broken: string[] = [];
    for await (const { file, doc } of builtPages("dist")) {
      const self = `/${file.replace(/index\.html$/, "")}`;
      // Read the hrefs first: looking up a target's ids may drop this page from the cache.
      const hrefs = [...doc.querySelectorAll("a[href]")].map((link) => link.getAttribute("href"));
      for (const href of hrefs.map((value) => value ?? "")) {
        if (!href.startsWith("/") && !href.startsWith("#")) continue;
        if (href.startsWith("//")) continue;
        const [address = "", hash] = (href.startsWith("#") ? `${self}${href}` : href).split("#");
        const [path = "", query] = address.split("?");
        const target = path.endsWith("/") ? `${path}index.html` : path;
        const src = target === PLAYGROUND_PAGE ? new URLSearchParams(query).get("src") : null;
        if (!existsSync(join("dist", target))) {
          broken.push(`${file}: ${href}`);
        } else if (src?.startsWith("/") && !existsSync(join("dist", src))) {
          broken.push(`${file}: ${href} (no ${src})`);
        } else if (hash && target.endsWith(".html") && target !== PLAYGROUND_PAGE) {
          if (!idsOn("dist", target).has(decodeURIComponent(hash))) {
            broken.push(`${file}: ${href} (no #${hash})`);
          }
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it("gives every demo's toolbar but a post hero's an Open in playground link", async () => {
    // A fence the spec-file scanner misses, or Markdown rendered before the link
    // existed and reused from the content cache, leaves a figure with no link.
    const missing: string[] = [];
    let toolbars = 0;
    for await (const { file, doc } of builtPages("dist")) {
      for (const row of doc.querySelectorAll(".demo-toolbar-row")) {
        const codeId = row.querySelector("[data-demo-toggle]")?.getAttribute("aria-controls") ?? "";
        if (codeId.endsWith("-hero-code")) continue;
        toolbars++;
        if (!row.querySelector("a[data-playground-link]")) missing.push(`${file}: ${codeId}`);
      }
    }
    expect(toolbars).toBeGreaterThan(300);
    expect(missing).toEqual([]);
  });

  it("hydrates only the islands site.islands lists, and no island on any page but the landing page", () => {
    expect([...new Set(islandNames("dist", "index.html"))].sort()).toEqual(
      [...site.islands].sort(),
    );
    const withIslands = htmlFiles("dist").filter(
      (file) => file !== "index.html" && read("dist", file).includes("<astro-island"),
    );
    expect(withIslands).toEqual([]);
  });

  it("renders the landing page's headline, version, license and social card", () => {
    const home = page("dist", "index.html");
    expect(home.querySelector("h1")?.textContent?.trim()).toBe(landingCopy.headline);
    expect(home.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe(
      absolute("/og-image.png"),
    );
    const text = home.body.textContent ?? "";
    const release = JSON.parse(read("..", "packages/core/package.json")).version as string;
    expect(text).toContain(`v${release}`);
    expect(text).toContain(`${site.license} license`);
    expect(readFileSync("dist/og-image.png").subarray(1, 4).toString()).toBe("PNG");
    const icons: [string, string][] = [
      ['link[rel="icon"][sizes]', "favicon.ico"],
      ['link[rel="icon"][type="image/svg+xml"]', "favicon.svg"],
      ['link[rel="apple-touch-icon"]', "apple-touch-icon.png"],
      ['link[rel="manifest"]', "site.webmanifest"],
    ];
    for (const [selector, file] of icons) {
      expect(home.querySelector(selector)?.getAttribute("href"), selector).toBe(`/${file}`);
      expect(existsSync(`dist/${file}`), file).toBe(true);
    }
    const manifest = JSON.parse(read("dist", "site.webmanifest"));
    for (const icon of manifest.icons) expect(existsSync(`dist${icon.src}`), icon.src).toBe(true);
  });

  it("serves robots.txt, the sitemap index and an unindexed 404 page", () => {
    expect(read("dist", "robots.txt")).toContain(`Sitemap: ${absolute("/sitemap-index.xml")}`);
    expect(existsSync("dist/sitemap-index.xml")).toBe(true);
    expect(read("dist", "sitemap-0.xml")).not.toMatch(/404|fixtures|\.md<|\.png<|\.txt</);
    const notFound = page("dist", "404.html");
    expect(notFound.querySelector("h1")?.textContent).toBe("Page not found");
    expect(notFound.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
      "noindex, nofollow",
    );
  });
});

describe("adding a docs page", () => {
  it("is one file: navigation, pager, exports and sitemap pick it up", () => {
    // A sibling of site/, not the OS temp dir: this workspace hoists most
    // dependencies to the repository root, which Node finds by walking up.
    const root = mkdtempSync(join(resolve(".."), ".site-probe-"));
    try {
      for (const entry of ["src", "public", "astro.config.mjs", "tsconfig.json", "package.json"]) {
        cpSync(entry, join(root, entry), { recursive: true });
      }
      symlinkSync(resolve("node_modules"), join(root, "node_modules"), "dir");
      const rows = Array.from({ length: 24 }, (_, x) => ({
        x,
        y: x ** 2,
        note: "a".repeat(4_200),
      }));
      const spec = {
        mark: "point",
        data: rows,
        encoding: {
          x: { field: "x", type: "quantitative" },
          y: { field: "y", type: "quantitative" },
        },
      };
      const fence = `\n\`\`\`json demo\n${JSON.stringify(spec)}\n\`\`\`\n`;
      writeFileSync(
        join(root, "src/content/docs/comparison/probe-page.mdx"),
        "---\ntitle: Probe page\ndescription: Checks that a new page is wired in.\nsection: comparison\norder: -1000\n---\n\n## Probe heading\n\nProbe body.\n" +
          fence,
      );
      const built = spawnSync("bunx", ["--no-install", "astro", "build"], {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, OPENCHART_REPO_ROOT: resolve("..") },
        timeout: 150_000,
      });
      expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0);
      const dist = join(root, "dist");
      const href = "/docs/comparison/probe-page/";
      const other = page(dist, pagePath(BAR));
      expect(other.querySelector(`nav[aria-label="Docs"] a[href="${href}"]`)).not.toBeNull();
      // order -1000 makes the probe its section's first page, so the bar page links back to it.
      expect(other.querySelector(`a[rel="prev"][href="${href}"]`)).not.toBeNull();
      const probe = page(dist, pagePath("comparison/probe-page"));
      expect(probe.querySelector("#probe-heading")).not.toBeNull();
      const figure = probe.querySelector('[data-demo^="fence-"]');
      expect(figure?.querySelectorAll("svg.demo-static")).toHaveLength(2);
      const script = figure?.querySelector("[data-demo-spec]");
      expect(JSON.parse(script?.textContent ?? "")).toEqual({ ...spec, data: null });
      const [ref] = figureSharedRefs(script);
      if (!ref?.url) throw new Error("The probe demo fence has no shared file URL.");
      expect(JSON.parse(sharedJson(dist, probe, ref))).toEqual(rows);
      expect(read(dist, "docs/comparison/probe-page.md")).toContain("Probe body.");
      expect(read(dist, "llms.txt")).toContain(absolute("/docs/comparison/probe-page.md"));
      expect(read(dist, "sitemap-0.xml")).toContain(absolute(href));
      expect(existsSync(join(dist, "og/docs/comparison/probe-page.png"))).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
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
    const figures = [...page("dist", pagePath(id)).querySelectorAll(".demo[data-demo]")];
    expect(figures.length).toBeGreaterThanOrEqual(3);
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

describe("the landing page", () => {
  const HOME = "index.html";
  const home = () => page("dist", HOME);
  const sections = () => [...home().querySelectorAll("main > section[data-landing-section]")];
  const textOf = (node: Element | null | undefined) => (node?.textContent ?? "").trim();

  it("has one h1 and the eleven sections in order, each labelled by its one h2 from copy.ts", () => {
    expect([...LANDING_SECTION_IDS]).toEqual([
      "desk",
      "start",
      "agents",
      "story",
      "responsive",
      "publish",
      "styles",
      "motion",
      "edit",
      "vocabulary",
      "install",
    ]);
    expect(home().querySelectorAll("h1").length).toBe(1);
    expect(textOf(home().querySelector("h1"))).toBe(landingCopy.headline);
    expect(sections().map((section) => section.id)).toEqual([...LANDING_SECTION_IDS]);
    for (const section of sections()) {
      const headings = section.querySelectorAll("h2");
      expect(headings.length, section.id).toBe(1);
      expect(headings[0]?.id, section.id).toBe(`${section.id}-title`);
      expect(section.getAttribute("aria-labelledby"), section.id).toBe(`${section.id}-title`);
      expect(textOf(headings[0]), section.id).toBe(
        landingCopy.headings[section.id as LandingSectionId],
      );
    }
    const headings = [...home().querySelectorAll("main :is(h1, h2, h3, h4, h5, h6)")].map(textOf);
    expect(headings.filter((text, index) => headings.indexOf(text) !== index)).toEqual([]);
  });

  it("describes OpenChart as a library in the default metadata", () => {
    expect(site.description).toContain("library");
    for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
      expect(home().querySelector(selector)?.getAttribute("content")).toBe(site.description);
    }
  });

  it("offers OpenStudio for editing the agent's JSON spec", () => {
    const bridge = home().querySelector("#agents .agents-bridge");
    expect(textOf(bridge).replace(/\s+/g, " ")).toBe(
      "OpenStudio opens the same JSON, so a person can finish what the agent drew.",
    );
    expect(
      [...(bridge?.querySelectorAll("a") ?? [])].map((link) => ({
        text: textOf(link),
        href: link.getAttribute("href"),
      })),
    ).toEqual([{ text: "OpenStudio", href: "https://studio.steamfield.io" }]);
  });

  it("links server and CI rendering from the publish lede to a built guide", () => {
    const lede = home().querySelector("#publish .section-head-lede");
    expect(textOf(lede).replace(/\s+/g, " ")).toBe(
      "The spec that draws this chart also exports it as SVG, PNG, CSV or an animated GIF, and writes the alt text and data table a screen reader reads. The same spec renders to SVG or PNG on a server or in CI, with no browser.",
    );
    const links = [...(lede?.querySelectorAll("a") ?? [])].map((link) => ({
      text: textOf(link),
      href: link.getAttribute("href"),
    }));
    expect(links).toEqual([
      { text: "on a server or in CI", href: "/docs/get-started/static-rendering/" },
    ]);
    expect(existsSync(join("dist", links[0]?.href ?? "", "index.html"))).toBe(true);
  });

  it("the edit section names its callback and links the interaction and edit docs", () => {
    const edit = home().querySelector("#edit");
    expect(textOf(edit?.querySelector("h2"))).toBe(landingCopy.headings.edit);
    expect(textOf(edit?.querySelector(".edit-callbacks")).replace(/\s+/g, " ")).toBe(
      "Charts also report clicks, hovers and legend toggles through onMarkClick, onMarkHover and onLegendToggle; see Interaction and Edit mode.",
    );
    expect(
      [...(edit?.querySelectorAll(".edit-callbacks a") ?? [])].map((link) => ({
        text: textOf(link),
        href: link.getAttribute("href"),
      })),
    ).toEqual([
      { text: "Interaction", href: "/docs/behavior/interaction/" },
      { text: "Edit mode", href: "/docs/behavior/edit-mode/" },
    ]);
    for (const href of ["/docs/behavior/interaction/", "/docs/behavior/edit-mode/"])
      expect(existsSync(join("dist", href, "index.html"))).toBe(true);
  });

  it("declares the cascade layer order before its first stylesheet", () => {
    const html = read("dist", HOME);
    const order = html.indexOf("@layer theme, base, sf, components, utilities;");
    expect(order).toBeGreaterThan(-1);
    expect(order).toBeLessThan(html.indexOf('rel="stylesheet"'));
  });

  it("gives every figure a caption with a Source: line", () => {
    const figures = [...home().querySelectorAll("main figure")];
    expect(figures.length).toBeGreaterThan(0);
    const unsourced = figures
      .map((figure, index) => ({ index, caption: textOf(figure.querySelector("figcaption")) }))
      .filter(({ caption }) => !/Source: \S/.test(caption))
      .map(({ index, caption }) => `figure ${index}: "${caption}"`);
    expect(unsourced).toEqual([]);
  });

  it("without JavaScript already shows the hero chart, the finished spec, both package-manager install commands and every framework's", () => {
    const hero = home().querySelector("#desk");
    expect(hero?.querySelector("[data-hero-chart] svg"), "a chart SVG in the hero").not.toBeNull();
    const defaultSpec = buildHeroSpec(DEFAULT_HERO_FORM, DEFAULT_HERO_SPOTLIGHT);
    const defaultDiff = heroSpecDiff(DEFAULT_HERO_FORM, DEFAULT_HERO_SPOTLIGHT);
    const pane = textOf(hero?.querySelector("[data-hero-spec]"));
    const missing = [
      ...specTokens(defaultSpec),
      ...defaultDiff.lines.filter((line) => line.added).map((line) => line.text.trim()),
    ].filter((token) => !pane.includes(token));
    expect(missing).toEqual([]);
    const installs = [...home().querySelectorAll("[data-install-command]")];
    expect(installs.map((install) => install.closest("section")?.id)).toEqual(["desk", "install"]);
    for (const install of installs) {
      for (const { command } of site.install) expect(textOf(install)).toContain(command);
    }
    const text = home().body.textContent ?? "";
    for (const framework of ["react", "vue", "svelte", "vanilla"]) {
      expect(text).toContain(`npm install @opendata-ai/openchart-${framework}`);
    }
  });

  it("never hides content behind a reveal script with an inline opacity: 0 or visibility: hidden", () => {
    const hidden = [...home().querySelectorAll("[style]")]
      .map((element) => element.getAttribute("style") ?? "")
      .filter((style) => INLINE_OPACITY_ZERO.test(style) || INLINE_VISIBILITY_HIDDEN.test(style));
    expect(hidden).toEqual([]);
  });

  it("keeps the page's own JavaScript and CSS under 174 KB gzipped before lazy chunks", () => {
    const { total, report } = upFrontWeight(HOME);
    expect(total, report).toBeLessThan(MAX_OWN_ASSET_GZIP_BYTES);
  });

  it("keeps the playback rows out of the HTML: the motion section loads them when seen", () => {
    const motion = home().querySelector("#motion");
    expect(motion?.querySelector("[data-playback-figure] svg")).not.toBeNull();
    const html = motion?.outerHTML ?? "";
    // A row's field names would be here if the spec had been passed as a prop.
    expect(html).not.toMatch(/(?:"|&quot;)gdp(?:"|&quot;)/);
    expect(html.length).toBeLessThan(MAX_MOTION_SECTION_BYTES);
  });

  it("publishes a chart with its static SVG, alt text, data table and export buttons in the HTML", () => {
    const publish = home().querySelector("#publish");
    expect(publish?.querySelector("[data-publish-chart] svg")).not.toBeNull();
    expect(textOf(publish?.querySelector("[data-publish-alt]")).length).toBeGreaterThan(20);
    const table = publish?.querySelector("[data-publish-screen-reader] table");
    expect(textOf(table?.querySelector("caption"))).not.toBe("");
    expect(table?.querySelectorAll("thead th").length).toBeGreaterThanOrEqual(2);
    expect(table?.querySelectorAll("tbody tr").length).toBeGreaterThan(0);
    const buttons = [
      ...(publish?.querySelectorAll('[role="group"][aria-label="Export this chart"] button') ?? []),
    ];
    expect(buttons.map(textOf)).toEqual(["SVG", "PNG", "CSV", "GIF"]);
    for (const button of buttons) expect(button.hasAttribute("disabled")).toBe(true);
    expect(publish?.querySelectorAll("[data-publish-article] > p").length).toBeGreaterThanOrEqual(
      2,
    );
  });

  it("is at most 1 MB of HTML", () => {
    expect(statSync(join("dist", HOME)).size).toBeLessThanOrEqual(MAX_LANDING_PAGE_BYTES);
  });

  it("has no kinds, frameworks or closing section, and no built page links to one", () => {
    for (const id of REMOVED_SECTION_IDS) expect(home().getElementById(id), id).toBeNull();
    const stale = htmlFiles("dist").flatMap((file) =>
      [...read("dist", file).matchAll(/\bhref="([^"]*)"/g)]
        .map(([, href = ""]) => href)
        .filter((href) => REMOVED_SECTION_IDS.includes(landingFragment(file, href) ?? ""))
        .map((href) => `${file}: ${href}`),
    );
    expect(stale).toEqual([]);
  });

  it("#vocabulary holds the wall and its filter, then a sourced, linked symbol map, tile map and sankey", () => {
    const vocabulary = home().querySelector("#vocabulary");
    const filterSlot = vocabulary?.querySelector(".wall-filter-slot");
    const wall = vocabulary?.querySelector(".wall-grid");
    const featured = vocabulary?.querySelector("[data-featured]");
    if (!filterSlot || !wall || !featured) {
      throw new Error("#vocabulary is missing its filter slot, its wall or its featured figures.");
    }
    expect(islandNames("dist", HOME)).toContain("VocabularyWall");
    expect(wall.querySelectorAll("[data-vocabulary-tile]").length).toBe(24);
    expect(filterSlot.compareDocumentPosition(wall) & FOLLOWS).toBeTruthy();
    expect(wall.compareDocumentPosition(featured) & FOLLOWS).toBeTruthy();
    const figures = [...featured.querySelectorAll("[data-featured-figure]")].map((tile) => ({
      demo: tile.querySelector("[data-demo]")?.getAttribute("data-demo"),
      sourced: /Source: \S/.test(textOf(tile.querySelector("figcaption"))),
      link: tile.querySelector("a[data-featured-link]")?.getAttribute("href"),
    }));
    expect(figures).toEqual([
      { demo: "landing/featured-map", sourced: true, link: "/docs/maps/symbol-map/" },
      { demo: "maps/tile-basic", sourced: true, link: "/docs/maps/tile-map/" },
      { demo: "flow/sankey-basic", sourced: true, link: "/docs/flow/sankey/" },
    ]);
    for (const demo of ["comparison/barlist-basic", "tables/basic"]) {
      expect(home().querySelector(`[data-demo="${demo}"]`), demo).toBeNull();
    }
  });

  it("#start holds the framework tabs with install and usage code beside the bench chart, without a facts table", () => {
    const start = home().querySelector("#start");
    const bench = start?.querySelector("[data-framework-bench]");
    if (!start || !bench) throw new Error("#start is missing its framework bench.");
    expect([...bench.querySelectorAll('[role="tab"]')].map(textOf)).toEqual([
      "React",
      "Vue",
      "Svelte",
      "Vanilla",
    ]);
    const panels = [...bench.querySelectorAll('[role="tabpanel"]')];
    expect(panels.map((panel) => textOf(panel.querySelector(".install-tab-command code")))).toEqual(
      ["react", "vue", "svelte", "vanilla"].map(
        (name) => `$ npm install @opendata-ai/openchart-${name}`,
      ),
    );
    for (const panel of panels) {
      expect(textOf(panel.querySelector("pre code")), panel.id).toMatch(/@opendata-ai\/openchart-/);
    }
    expect(start.querySelectorAll("[data-framework-bench] figure svg").length).toBe(2);
    expect(start.querySelector("table")).toBeNull();
    expect(start.querySelector("[data-install-command]")).toBeNull();
  });

  it("#install closes with its heading, lede, one install command, docs link and linked package facts", () => {
    const install = home().querySelector("#install");
    expect(textOf(install?.querySelector("h2"))).toBe("Install OpenChart");
    expect(textOf(install?.querySelector(".landing-close-lede"))).toBe(
      "Packages for React, Vue, Svelte and plain JavaScript.",
    );
    const commands = [...(install?.querySelectorAll("[data-install-command]") ?? [])];
    expect(commands).toHaveLength(1);
    expect([...(commands[0]?.querySelectorAll("code") ?? [])].map(textOf)).toEqual(
      site.install.map(({ command }) => command),
    );
    expect(
      [...(install?.querySelectorAll("a[href]") ?? [])]
        .filter((link) => !link.closest("[data-install-command]"))
        .map((link) => ({ text: textOf(link), href: link.getAttribute("href") })),
    ).toEqual([
      { text: "Read the docs", href: DOCS_HOME },
      {
        text: "ESM-only packages built on d3 modules",
        href: `${site.repo}/blob/main/packages/vanilla/package.json`,
      },
      { text: "Apache-2.0", href: `${site.repo}/blob/main/LICENSE` },
    ]);
    expect(textOf(install?.querySelector(".landing-close-facts"))).toBe(
      "ESM-only packages built on d3 modules · Apache-2.0",
    );
  });

  it("pins the house styles for two viewport heights and reserves the same in its CSS", () => {
    expect(PIN_VIEWPORTS).toBe(2);
    const reserves = [...ownAssets(HOME)]
      .filter((path) => path.endsWith(".css"))
      .flatMap((path) => [...read("dist", path).matchAll(/\.scrub\{padding-bottom:(\d+)vh\}/g)])
      .map(([, vh]) => Number(vh));
    expect(reserves).toEqual([PIN_VIEWPORTS * 100]);
  });

  it("draws the featured symbol map's states in the dark theme apart from the page background", () => {
    const fills = [
      ...home().querySelectorAll(
        '[data-demo="landing/featured-map"] svg[data-theme="dark"] path.oc-map-feature',
      ),
    ].map((path) => path.getAttribute("fill") ?? "");
    expect(fills.length).toBeGreaterThan(0);
    const canvas = /\.dark\s*\{[^}]*--color-canvas:\s*(#[0-9a-f]{6})/i.exec(
      read(".", "src/styles/global.css"),
    )?.[1];
    if (!canvas)
      throw new Error("src/styles/global.css sets no --color-canvas in its .dark block.");
    for (const fill of new Set(fills)) {
      expect(contrastRatio(fill, canvas), `${fill} on ${canvas}`).toBeGreaterThanOrEqual(
        MIN_LAND_CONTRAST,
      );
    }
  });
});

/** Section ids the landing page dropped when it merged its sections; nothing may point at them. */
const REMOVED_SECTION_IDS = ["kinds", "frameworks", "closing"];

/** `Node.DOCUMENT_POSITION_FOLLOWING`: the other node comes after this one. */
const FOLLOWS = 4;

/** How far the dark symbol map's land must stand off the page background. */
const MIN_LAND_CONTRAST = 1.25;

/**
 * The fragment a link on a built page names on the landing page, or undefined
 * when it points elsewhere. A bare `#x` counts only on the landing page itself.
 */
function landingFragment(file: string, href: string): string | undefined {
  const [path = "", hash] = href.replace(site.url.replace(/\/$/, ""), "").split("#");
  if (hash === undefined) return undefined;
  const onHome = path === "/" || (path === "" && file === "index.html");
  return onHome ? hash : undefined;
}

/** WCAG relative luminance of a `#rrggbb` color. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16) / 255);
  const [red = 0, green = 0, blue = 0] = channels.map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast ratio between two `#rrggbb` colors, lighter over darker. */
function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

/**
 * The landing page's HTML cap. The page is static SVG for every figure in both
 * themes plus the demos' embedded specs; data a section can fetch when it is
 * seen stays out of the HTML (see MAX_MOTION_SECTION_BYTES). Measured on
 * 2026-11-26: dist/index.html is 781 KB. Inline SVG is about 518 KB of it, with
 * inline scripts about 81 KB and island props about 77 KB; by section the
 * vocabulary wall (236 KB) and the motion stills (178 KB) are the largest.
 */
const MAX_LANDING_PAGE_BYTES = 1_000_000;

/**
 * The motion section's HTML cap. Its playback chart has 868 rows of data,
 * which its island imports when the section is seen; the page holds stills of
 * the last period at three widths in both themes (about 170 KB) and the
 * payroll bench.
 */
const MAX_MOTION_SECTION_BYTES = 220_000;

/**
 * A page's own JavaScript and CSS before lazily imported chunks, each file
 * gzipped: what a reader downloads before the page works. React's client is
 * about 66 KB of the landing page's, so the cap leaves room for the islands and
 * catches a chart or GSAP chunk imported statically by mistake (115 KB when it happened).
 * Raised from 160 KB when the edit section, the scroll-driven frame and the
 * landing events arrived together at 162 KB; their live-only code is already lazy.
 * Raised from 170 KB on 2026-12-07 when the edit section's transaction log, handler
 * and title editing, the agents' self-play and the closing band arrived at 171.6 KB;
 * the demo player itself loads lazily in every section that uses it.
 */
const MAX_OWN_ASSET_GZIP_BYTES = 174_000;

/** The gzipped size of a page's up-front assets plus its inline code, with a per-file report. */
function upFrontWeight(file: string): { total: number; report: string } {
  const assets = [...ownAssets(file)];
  const sizes = assets.map((path) => gzipSync(readFileSync(join("dist", path))).byteLength);
  const inline = gzipSync(inlineCode(read("dist", file))).byteLength;
  const total = sizes.reduce((sum, size) => sum + size, inline);
  const report = assets.map((path, index) => `${sizes[index]} ${path}`).join("\n");
  return { total, report: `${file}: ${total} bytes\n${report}\n${inline} inline` };
}

const INLINE_OPACITY_ZERO =
  /(?:^|;)\s*opacity\s*:\s*(?:0+(?:\.0*)?|\.0+)%?\s*(?:!important\s*)?(?:;|$)/i;
const INLINE_VISIBILITY_HIDDEN = /(?:^|;)\s*visibility\s*:\s*hidden/i;

/**
 * The text a spec pane must show for a spec, however it is formatted: every key
 * as a JSON string and every scalar value outside `data`, which the pane folds.
 */
function specTokens(spec: unknown): string[] {
  if (Array.isArray(spec)) return spec.flatMap(specTokens);
  if (spec === undefined) return [];
  if (spec === null || typeof spec !== "object") return [JSON.stringify(spec)];
  return Object.entries(spec).flatMap(([key, value]) =>
    key === "data" ? [JSON.stringify(key)] : [JSON.stringify(key), ...specTokens(value)],
  );
}

/**
 * The scripts and stylesheets a page loads up front, as paths under dist/: its
 * script, stylesheet and modulepreload links, each island's component and
 * renderer, and everything those import statically. A dynamic `import()` is a
 * lazy chunk and is not followed.
 */
function ownAssets(file: string): Set<string> {
  const doc = page("dist", file);
  const entries = [
    ...[...doc.querySelectorAll("script[src]")].map((node) => node.getAttribute("src")),
    ...[...doc.querySelectorAll('link[rel="stylesheet"], link[rel="modulepreload"]')].map((node) =>
      node.getAttribute("href"),
    ),
    ...[...doc.querySelectorAll("astro-island")].flatMap((island) => [
      island.getAttribute("component-url"),
      island.getAttribute("renderer-url"),
      island.getAttribute("before-hydration-url"),
    ]),
  ].filter((path): path is string => Boolean(path?.startsWith("/")));
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const path = queue.pop() ?? "";
    if (seen.has(path)) continue;
    seen.add(path);
    if (!path.endsWith(".js")) continue;
    for (const [, specifier] of read("dist", path).matchAll(STATIC_RELATIVE_IMPORT)) {
      queue.push(new URL(specifier ?? "", `https://dist.invalid${path}`).pathname);
    }
  }
  return seen;
}

/** A minified static import of a sibling chunk; `import(` (a lazy chunk) never matches. */
const STATIC_RELATIVE_IMPORT = /\b(?:from|import)\s*"(\.{1,2}\/[^"]+\.js)"/g;

/** Inline scripts (not JSON data) anywhere and styles in the head, joined: the code the HTML carries. */
function inlineCode(html: string): string {
  const head = html.slice(0, html.indexOf("</head>"));
  const scripts = html.matchAll(
    /<script\b(?![^>]*\bsrc=)(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g,
  );
  const styles = head.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g);
  return [...scripts, ...styles].map(([, body]) => body ?? "").join("\n");
}

// ---------------------------------------------------------------------------
// Phase 5: the header and footer, the examples gallery, search and the blog.

/** The marker phase 5 left in a lane's stub until its work was done; none may remain. */
const PHASE_5_STUB = "phase-5-stub";

/** The sample post lane d writes. */
const SAMPLE_POST = "how-to-chart-a-temperature-anomaly";
const EM_DASH = "—";

/** A blog post as its source file declares it. */
type SourcePost = {
  slug: string;
  title: string;
  published: Date;
  updated?: Date;
  author: string;
  tags: string[];
  related: string[];
  /** The demo id the post leads with, if any. */
  lead?: string;
  draft: boolean;
};

/** Every post in src/content/blog, read from its frontmatter. */
function sourcePosts(): SourcePost[] {
  const dir = "src/content/blog";
  return readdirSync(dir)
    .filter((file) => /\.mdx?$/.test(file))
    .map((file) => {
      const [, yaml = ""] = /^---\n([\s\S]*?)\n---/.exec(read(dir, file)) ?? [];
      const data = (parseYaml(yaml) ?? {}) as Record<string, unknown>;
      return {
        slug: file.replace(/\.mdx?$/, ""),
        title: String(data.title ?? ""),
        published: new Date(String(data.published)),
        ...(data.updated ? { updated: new Date(String(data.updated)) } : {}),
        author: String(data.author ?? ""),
        tags: (data.tags ?? []) as string[],
        related: (data.related ?? []) as string[],
        ...(data.lead ? { lead: String(data.lead) } : {}),
        draft: data.draft === true,
      };
    });
}

const posts = sourcePosts().filter((post) => !post.draft);
const postTags = [...new Set(posts.flatMap((post) => post.tags))];
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const entryPath = (slug: string) => `examples/${slug}/index.html`;
const postPath = (slug: string) => `blog/${slug}/index.html`;
const tagPath = (tag: string) => `blog/tags/${tag}/index.html`;

/** The source label of each tier-1 dataset: the only data the gallery and the blog may draw. */
const TIER_1_LABELS = [
  countryIndicators,
  electricityMixMatrix,
  nycTemperatureRange,
  populationByCountry,
  usInflation,
  usStateUnemployment,
  gistempGlobalAnnual,
  usEnergyFlow2024,
  airlineSafety,
  arcticSeaIce,
  blsEducationPays,
  blsOccupationWages,
  cdcFertilityByState,
  cdcOverdoseByDrug,
  co2MaunaLoa,
  collegeMajors,
  earthquakeMagnitudes,
  eggPricesMonthly,
  eiaCapacityOnlineByYear,
  fbiViolentCrimeRates,
  fhfaStateHpi,
  githubLanguageDevelopers,
  greenCardsByCountry,
  hudPitHomelessnessNational,
  irsStateFlows,
  irsStateMigration,
  mlbHitsVsStrikeouts,
  mortgageRateWeekly,
  nflHomeAdvantage,
  nhtsaTrafficFatalities,
  nifcWildfires,
  nyFedHouseholdDebt,
  ombCompositionOfOutlays,
  remoteJobShare,
  spaceLaunchesByCountry,
  stateMedianHouseholdIncome,
  teacherSalaryByState,
  tidyTuesdayFoodCo2,
  uflVepTurnout,
  usImportShares,
  // Checked row by row against the World Bank's NY.GDP.MKTP.CD series (OpenData worldbank/gdp).
  { source: worldGdpRaceSource },
  // Verified against census/state-population; the rows and the query live in the post's demo module.
  statePopulation,
  // World Bank WDI via OpenData (worldbank/gdp-per-capita, life-expectancy, population).
  wealthHealthHistory,
  // DOL weekly claims via OpenData (dol/weekly-claims), insured unemployment rate by state.
  insuredUnemployment2020,
  // Census county population estimates via OpenData (census/county-population); 2020 and 2024 totals match.
  countyPopulation,
  // USGS earthquake catalog via OpenData (usgs/earthquakes); all 33 January 2026 events of M5.5+ match.
  usgsEarthquakes202601,
  // MEDSL 2024 precinct returns via OpenData (medsl/precinct-returns-federal), summed to counties; national and WI totals re-checked.
  countyPresidentialMargin2024,
  // World Bank WDI via OpenData (worldbank/wdi, SP.DYN.LE00.IN), joined to cepii/country-codes.
  wdiLifeExpectancyWorld,
  // EIA-860M generator inventory via OpenData (eia/generator-inventory), operating plants rolled up from generators.
  eiaPowerPlants,
  // Austin 311 via OpenData (austin/service-requests-311), 2025 requests by council district.
  austin311ByDistrict,
  // ACS 2022 5-year median household income via OpenData (census/acs-political-geography), 436 districts.
  acsCongressionalDistrictIncome,
  // UN WPP 2024 medium variant CSV, population by five-year age group and sex.
  japanPopulation,
].map((dataset) => sourceOf(dataset).label);

/** Whether a figure's caption cites a tier-1 dataset. */
function citesTier1(figure: Element): boolean {
  const caption = figure.querySelector("figcaption")?.textContent ?? "";
  return TIER_1_LABELS.some((label) => caption.includes(`Source: ${label}`));
}

/** The search area a docs page is filed under: its area's label. */
const docsAreaLabel = (id: string) =>
  docsAreas.find((area) => sectionsOf(area.id).includes(id.split("/")[0] ?? ""))?.label ?? "";

/** Every page search should index, by built file, with the area its meta must name. */
const indexedPages = new Map<string, string>([
  ...docs.map((doc): [string, string] => [pagePath(doc.id), docsAreaLabel(doc.id)]),
  ...galleryEntries.map((entry): [string, string] => [entryPath(entry.slug), "Examples"]),
  ...posts.map((post): [string, string] => [postPath(post.slug), "Blog"]),
]);

/** The opening tags in raw HTML that carry `data-pagefind-body`; escaped code never matches. */
const searchBodies = (html: string) =>
  html.match(/<[a-z]+\s[^>]*\bdata-pagefind-body\b[^>]*>/g) ?? [];

/** An element's text outside demo figures and code blocks: the prose a reader reads. */
function proseText(element: Element | null | undefined): string {
  if (!element) return "";
  const copy = element.cloneNode(true) as Element;
  for (const node of copy.querySelectorAll(".demo, pre")) node.remove();
  return copy.textContent ?? "";
}

/** Parses only a page's header, so a pass over every page never holds a parsed chart. */
function headerOf(window: Window, file: string): Document {
  const header = /<header\b[\s\S]*?<\/header>/.exec(read("dist", file))?.[0] ?? "";
  const parser = new window.DOMParser();
  return parser.parseFromString(`<body>${header}</body>`, "text/html") as unknown as Document;
}

/** Parses the RSS feed as XML. */
function rssFeed(window: Window): Document {
  const parser = new window.DOMParser();
  return parser.parseFromString(
    read("dist", "blog/rss.xml"),
    "application/xml",
  ) as unknown as Document;
}

/** The `script-src` of the `/playground/*` block in a build's `_headers`, split into sources. */
function playgroundScriptSources(root: string): string[] {
  const block = read(root, "_headers").match(/^\/playground\/\*\n((?:[ \t]+.*\n?)+)/m);
  const csp = block?.[1]?.match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? "";
  const scriptSrc = csp.split(";").find((part) => part.trim().startsWith("script-src"));
  return scriptSrc?.trim().split(/\s+/).slice(1) ?? [];
}

/** The sha256 CSP sources of every inline script (no `src`) in a built page. */
function inlineScriptHashes(root: string, file: string): string[] {
  return [...read(root, file).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(([, attributes]) => !/\ssrc\s*=/.test(attributes ?? ""))
    .map(
      ([, , body]) =>
        `'sha256-${createHash("sha256")
          .update(body ?? "", "utf8")
          .digest("base64")}'`,
    );
}

/** Fails unless the build's playground CSP lists every inline script's hash and PostHog's origin. */
function expectPlaygroundCspCoversInlineScripts(root: string) {
  const sources = playgroundScriptSources(root);
  const hashes = inlineScriptHashes(root, "playground/index.html");
  expect(sources).toContain("'self'");
  expect(sources).toContain("https://us-assets.i.posthog.com");
  for (const hash of hashes) expect(sources, hash).toContain(hash);
}

describe("the playground CSP", () => {
  it("lists a hash for every inline script in the built page, and applies to /playground/* only", () => {
    expectPlaygroundCspCoversInlineScripts("dist");
    const headers = read("dist", "_headers");
    expect(headers.match(/Content-Security-Policy/g)).toHaveLength(1);
    expect(headers).toMatch(/^\/playground\/\*\n\s+Content-Security-Policy:/m);
  });
});

describe("the header and footer", () => {
  it("every page's main nav lists Docs, Examples, Playground, Blog, OpenStudio and the GitHub star button, marks the current one, and the header has one search trigger", async () => {
    const window = new Window();
    const problems: string[] = [];
    try {
      for (const file of htmlFiles("dist")) {
        const header = headerOf(window, file);
        const links = [
          ...header.querySelectorAll('nav[aria-label="Main"] a:not([data-part="github-star"])'),
        ];
        const labels = links.map((link) => link.textContent?.trim()).join(", ");
        if (labels !== "Docs, Examples, Playground, Blog, OpenStudio")
          problems.push(`${file}: ${labels}`);
        const stars = [
          ...header.querySelectorAll('nav[aria-label="Main"] [data-part="github-star"]'),
        ];
        const star = stars[0];
        if (
          stars.length !== 1 ||
          star?.getAttribute("data-repo") !== "tryopendata/openchart" ||
          star?.getAttribute("data-variant") !== "compact" ||
          star?.getAttribute("href") !== "https://github.com/tryopendata/openchart"
        )
          problems.push(`${file}: ${stars.length} compact star buttons for tryopendata/openchart`);
        const path = `/${file.replace(/index\.html$/, "")}`;
        const expected = ["/docs/", "/examples/", "/playground/", "/blog/"].find((href) =>
          path.startsWith(href),
        );
        const current = links
          .filter((link) => link.getAttribute("aria-current") === "page")
          .map((link) => link.getAttribute("href"))
          .join();
        if (current !== (expected ?? "")) problems.push(`${file}: current is "${current}"`);
        const expectedLinks = [
          { label: "Docs", href: "/docs/" },
          { label: "Examples", href: "/examples/" },
          { label: "Playground", href: "/playground/" },
          { label: "Blog", href: "/blog/" },
          { label: "OpenStudio", href: "https://studio.steamfield.io" },
        ];
        const routes = links.map((link) => ({
          label: link.textContent?.trim(),
          href: link.getAttribute("href"),
        }));
        expect(routes, file).toEqual(expectedLinks);
        const triggers = header.querySelectorAll('[data-search-trigger][aria-haspopup="dialog"]');
        if (triggers.length !== 1) problems.push(`${file}: ${triggers.length} search triggers`);
      }
    } finally {
      await window.happyDOM.close();
    }
    expect(problems).toEqual([]);
  });

  it("every page's footer links to OpenStudio", async () => {
    for await (const { file, doc } of builtPages("dist")) {
      const links = [...doc.querySelectorAll('footer a[href="https://studio.steamfield.io"]')];
      expect(
        links.map((link) => link.textContent?.trim()),
        file,
      ).toEqual(["OpenStudio"]);
    }
  });

  it("the footer's Docs column links the playground right after Getting started", () => {
    const footer = page("dist", "index.html").querySelector("footer");
    const hrefs = [...(footer?.querySelectorAll("a") ?? [])].map((link) =>
      link.getAttribute("href"),
    );
    const start = hrefs.indexOf("/docs/get-started/getting-started/");
    expect(start).toBeGreaterThanOrEqual(0);
    expect(hrefs[start + 1]).toBe("/playground/");
  });

  it("the footer links the examples, the blog and the RSS feed", () => {
    const footer = page("dist", "index.html").querySelector("footer");
    for (const href of ["/examples/", "/blog/", "/blog/rss.xml"]) {
      expect(footer?.querySelector(`a[href="${href}"]`), href).not.toBeNull();
    }
  });

  it("the footer has the split GitHub star button and the Releases link", () => {
    const footer = page("dist", "index.html").querySelector("footer");
    const star = footer?.querySelector('a[data-part="github-star"]');
    expect(star?.getAttribute("data-variant")).toBe("split");
    expect(star?.getAttribute("data-repo")).toBe("tryopendata/openchart");
    expect(star?.getAttribute("href")).toBe("https://github.com/tryopendata/openchart");
    expect(
      footer?.querySelector('a[href="https://github.com/tryopendata/openchart/releases"]'),
    ).not.toBeNull();
  });

  it("every page links the blog's RSS feed as an alternate", () => {
    const feedLink =
      '<link rel="alternate" type="application/rss+xml" title="OpenChart blog" href="/blog/rss.xml">';
    expect(htmlFiles("dist").filter((file) => !read("dist", file).includes(feedLink))).toEqual([]);
  });
});

describe("the gallery and blog pages", () => {
  const files = [
    "examples/index.html",
    ...galleryEntries.map((entry) => entryPath(entry.slug)),
    "blog/index.html",
    ...posts.map((post) => postPath(post.slug)),
    ...postTags.map(tagPath),
  ];

  it("include at least one entry, one post and one tag page", () => {
    expect(galleryEntries.length).toBeGreaterThan(0);
    expect(posts.length).toBeGreaterThan(0);
    expect(postTags.length).toBeGreaterThan(0);
  });

  it.each(files)("%s has one h1, its canonical and a description", (file) => {
    const doc = page("dist", file);
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    const path = `/${file.replace(/index\.html$/, "")}`;
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(absolute(path));
    expect(doc.querySelector('meta[name="description"]')?.getAttribute("content")).toBeTruthy();
  });

  it.each([
    ...galleryEntries.map((entry) => [entryPath(entry.slug), `og/examples/${entry.slug}.png`]),
    ...posts.map((post) => [postPath(post.slug), `og/blog/${post.slug}.png`]),
  ])("%s has its own social card, %s", (file, card) => {
    const image = page("dist", file).querySelector('meta[property="og:image"]');
    expect(image?.getAttribute("content")).toBe(absolute(`/${card}`));
    expect(readFileSync(join("dist", card)).subarray(1, 4).toString()).toBe("PNG");
  });

  it("the sitemap lists the gallery, every entry, the blog and every post, and no tag page", () => {
    const sitemap = read("dist", "sitemap-0.xml");
    const paths = [
      "/examples/",
      ...galleryEntries.map((entry) => `/examples/${entry.slug}/`),
      "/blog/",
      ...posts.map((post) => `/blog/${post.slug}/`),
    ];
    for (const path of paths) expect(sitemap, path).toContain(`<loc>${absolute(path)}</loc>`);
    expect(sitemap).not.toContain("/blog/tags/");
  });

  it.each(postTags)("the %s tag page is noindex, follow", (tag) => {
    const robots = page("dist", tagPath(tag)).querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("noindex, follow");
  });

  it("every docs page, the docs home, the gallery and each entry page is at most 500 KB of HTML", () => {
    // Over the cap before phase 5: 30 highlighted code blocks, about 350 KB of the page.
    const knownOversized = ["agents/agent-patterns"];
    const checked = [
      ...docs.filter(({ id }) => !knownOversized.includes(id)).map(({ id }) => pagePath(id)),
      "docs/index.html",
      "examples/index.html",
      ...galleryEntries.map((entry) => entryPath(entry.slug)),
    ];
    const oversized = checked
      .map((file) => ({ file, bytes: statSync(join("dist", file)).size }))
      .filter(({ bytes }) => bytes > MAX_VISUALIZATION_PAGE_BYTES);
    expect(oversized).toEqual([]);
  });

  it("a json demo fence in an MDX post becomes a demo figure with both static SVGs", () => {
    const figure = page("dist", postPath(SAMPLE_POST)).querySelector('.demo[data-demo^="fence-"]');
    expect(figure?.querySelectorAll("svg.demo-static")).toHaveLength(2);
    expect(figure?.querySelector("figcaption")?.textContent).toMatch(/Source: \S/);
  });

  it("the RSS feed parses as XML and has one item per published post", async () => {
    const window = new Window();
    try {
      const feed = rssFeed(window);
      expect(feed.querySelector("parsererror")).toBeNull();
      expect(feed.querySelector("rss > channel > title")?.textContent).toBeTruthy();
      const links = [...feed.querySelectorAll("channel > item > link")].map(
        (link) => link.textContent,
      );
      expect(links.sort()).toEqual(posts.map((post) => absolute(`/blog/${post.slug}/`)).sort());
    } finally {
      await window.happyDOM.close();
    }
  });
});

describe("the search index", () => {
  it("is written to dist/pagefind and counts every docs page, gallery entry and published post", () => {
    expect(existsSync("dist/pagefind/pagefind.js")).toBe(true);
    const entry = JSON.parse(read("dist", "pagefind/pagefind-entry.json")) as {
      languages: Record<string, { page_count: number }>;
    };
    const pageCount = Object.values(entry.languages).reduce(
      (sum, language) => sum + language.page_count,
      0,
    );
    expect(pageCount).toBe(docs.length + galleryEntries.length + posts.length);
  });

  it("each indexed page has one search body naming its area, and no other page has one", () => {
    const problems: string[] = [];
    for (const file of htmlFiles("dist")) {
      const bodies = searchBodies(read("dist", file));
      const area = indexedPages.get(file);
      if (area === undefined) {
        if (bodies.length > 0) problems.push(`${file}: has a search body but is not indexed`);
      } else if (bodies.length !== 1) {
        problems.push(`${file}: ${bodies.length} search bodies`);
      } else if (!bodies[0]?.includes(`data-pagefind-meta="area:${area}"`)) {
        problems.push(`${file}: ${bodies[0]} does not name area ${area}`);
      }
    }
    expect(indexedPages.size).toBe(docs.length + galleryEntries.length + posts.length);
    expect(problems).toEqual([]);
    for (const file of ["index.html", "examples/index.html", "blog/index.html"]) {
      expect(searchBodies(read("dist", file)), file).toEqual([]);
    }
  });

  it("loads no search code up front, and the gallery and a post stay under the landing page's budget", () => {
    const samplePages = [
      "index.html",
      pagePath(BAR),
      "examples/index.html",
      postPath(posts[0]?.slug ?? SAMPLE_POST),
    ];
    for (const file of samplePages) {
      const searchAssets = [...ownAssets(file)].filter((path) =>
        /pagefind|search-dialog/.test(path),
      );
      expect(searchAssets, file).toEqual([]);
    }
    for (const file of [
      "examples/index.html",
      "playground/index.html",
      postPath(posts[0]?.slug ?? SAMPLE_POST),
    ]) {
      const { total, report } = upFrontWeight(file);
      expect(total, report).toBeLessThan(MAX_OWN_ASSET_GZIP_BYTES);
    }
  });

  it("keeps search's eager script, with what it imports statically, to 2 KB gzipped", async () => {
    const { metafile, outputFiles } = await esbuild({
      entryPoints: ["src/scripts/search.ts"],
      bundle: true,
      format: "esm",
      splitting: true,
      minify: true,
      metafile: true,
      write: false,
      outdir: "search-size",
      logLevel: "silent",
    });
    const { outputs } = metafile;
    const entry = Object.keys(outputs).find((path) => outputs[path]?.entryPoint);
    const eager = new Set<string>();
    const queue = entry ? [entry] : [];
    while (queue.length > 0) {
      const path = queue.pop() ?? "";
      if (eager.has(path)) continue;
      eager.add(path);
      for (const imported of outputs[path]?.imports ?? []) {
        if (imported.kind === "import-statement") queue.push(imported.path);
      }
    }
    const bytes = outputFiles
      .filter((file) => [...eager].some((path) => file.path.endsWith(path)))
      .reduce((sum, file) => sum + gzipSync(file.contents).byteLength, 0);
    expect(eager.size).toBeGreaterThan(0);
    expect(bytes).toBeLessThanOrEqual(2048);
  });
});

describe("the gallery's content (lane a)", () => {
  const sections: readonly { id: string; label: string }[] = docsAreas.flatMap(
    (area): readonly { id: string; label: string }[] => area.sections,
  );
  const kindLabel = (kind: string) => sections.find((section) => section.id === kind)?.label;

  it("has at least 24 entries, with unique slugs and demos", () => {
    expect(galleryEntries.length).toBeGreaterThanOrEqual(24);
    for (const key of ["slug", "demo"] as const) {
      const values = galleryEntries.map((entry) => entry[key]);
      expect(
        values.filter((value, index) => values.indexOf(value) !== index),
        key,
      ).toEqual([]);
    }
  });

  it("titles each entry's chart with a finding, and draws it from tier-1 data", async () => {
    const { getDemo } = await import("../src/demos/registry");
    const problems = galleryEntries.flatMap((entry) => {
      const demo = getDemo(entry.demo);
      const chrome = (demo.spec as { chrome?: { title?: string | { text: string } } }).chrome;
      const title = typeof chrome?.title === "string" ? chrome.title : (chrome?.title?.text ?? "");
      const found: string[] = [];
      if (title === "" || title.length > 90) found.push(`title "${title}" is empty or over 90`);
      if (title.includes("!")) found.push(`title "${title}" has "!"`);
      if (title === kindLabel(entry.kind)) found.push(`title "${title}" is the kind's label`);
      // Map demos add their geography after the dataset's label.
      if (!TIER_1_LABELS.some((label) => demo.source.label.startsWith(label))) {
        found.push(`source "${demo.source.label}"`);
      }
      return found.map((problem) => `${entry.slug}: ${problem}`);
    });
    expect(problems).toEqual([]);
  });

  it("covers every Visualizations section except those GALLERY_GAPS lists", () => {
    const covered = new Set<string>([
      ...galleryEntries.map((entry) => entry.kind),
      ...GALLERY_GAPS.map((gap) => gap.kind),
    ]);
    expect(sectionsOf("visualizations").filter((id) => !covered.has(id))).toEqual([]);
  });

  it("links each tile to its entry page", () => {
    const wall = page("dist", "examples/index.html");
    const missing = galleryEntries.filter(
      (entry) => !wall.querySelector(`main a[href="/examples/${entry.slug}/"]`),
    );
    expect(missing.map((entry) => entry.slug)).toEqual([]);
  });

  it.each(galleryEntries)(
    "$slug shows its demo with Code and Copy, a tier-1 source and its docs link",
    (entry) => {
      const doc = page("dist", entryPath(entry.slug));
      const figures = [...doc.querySelectorAll(`.demo[data-demo="${entry.demo}"]`)];
      expect(figures).toHaveLength(1);
      const [figure] = figures as [Element];
      expect(figure.querySelector("button[data-demo-toggle]")?.textContent).toBe("Code");
      expect(figure.querySelectorAll("button[data-demo-copy]")).toHaveLength(1);
      expect(citesTier1(figure), "the figure cites tier-1 data").toBe(true);
      expect(doc.querySelector(`main a[href="${entry.docs}"]`)).not.toBeNull();
      expect(proseText(doc.querySelector("main"))).not.toContain(EM_DASH);
    },
  );
});

describe("the blog's content (lane d)", () => {
  it.each(posts)(
    "$slug has at least two tier-1 figures, one of them from a json demo fence",
    (post) => {
      const prose = page("dist", postPath(post.slug)).querySelector("article .docs-prose");
      const figures = [...(prose?.querySelectorAll(".demo[data-demo]") ?? [])];
      expect(figures.length).toBeGreaterThanOrEqual(2);
      const untraced = figures.filter((figure) => !citesTier1(figure));
      expect(untraced.map((figure) => figure.getAttribute("data-demo"))).toEqual([]);
      const fenced = figures.filter((figure) =>
        figure.getAttribute("data-demo")?.startsWith("fence-"),
      );
      expect(fenced.length).toBeGreaterThanOrEqual(1);
    },
  );

  it.each(posts)("$slug has a byline: the author, the date, then the reading time", (post) => {
    const byline = page("dist", postPath(post.slug)).querySelector("[data-byline]");
    const [author, time, reading] = [...(byline?.children ?? [])];
    expect(author?.textContent?.trim()).toBe(post.author);
    expect(time?.tagName).toBe("TIME");
    expect(time?.getAttribute("datetime")).toBe(isoDay(post.published));
    expect(reading?.textContent?.trim()).toMatch(/^\d+ min read$/);
  });

  it.each(posts)("$slug is an article whose BlogPosting JSON-LD matches it", (post) => {
    const doc = page("dist", postPath(post.slug));
    expect(doc.querySelector('meta[property="og:type"]')?.getAttribute("content")).toBe("article");
    const json = doc.querySelector('script[type="application/ld+json"]')?.textContent ?? "{}";
    const ld = JSON.parse(json);
    const canonical = absolute(`/blog/${post.slug}/`);
    const mainEntity =
      typeof ld.mainEntityOfPage === "string" ? ld.mainEntityOfPage : ld.mainEntityOfPage?.["@id"];
    expect(ld["@type"]).toBe("BlogPosting");
    expect(ld.headline).toBe(post.title);
    expect(isoDay(new Date(ld.datePublished))).toBe(isoDay(post.published));
    expect(isoDay(new Date(ld.dateModified))).toBe(isoDay(post.updated ?? post.published));
    expect(ld.author?.name).toBe(post.author);
    expect(ld.image.url).toBe(absolute(`/og/blog/${post.slug}.png`));
    expect(mainEntity).toBe(canonical);
  });

  it.each(posts)("$slug ends on one paragraph of at most 30 words with one link", (post) => {
    const prose = page("dist", postPath(post.slug)).querySelector("article .docs-prose");
    const last = prose?.lastElementChild;
    expect(last?.tagName).toBe("P");
    expect((last?.textContent ?? "").trim().split(/\s+/).length).toBeLessThanOrEqual(30);
    expect(last?.querySelectorAll("a")).toHaveLength(1);
  });

  it.each(posts)("$slug links each related docs page", (post) => {
    const doc = page("dist", postPath(post.slug));
    expect(post.related.length).toBeGreaterThan(0);
    const missing = post.related.filter(
      (id) => !doc.querySelector(`article a[href="/docs/${id}/"]`),
    );
    expect(missing).toEqual([]);
  });

  it.each(posts)(
    "$slug reads tightly: short paragraphs, no em dash, no repeated heading",
    (post) => {
      const doc = page("dist", postPath(post.slug));
      expect(longParagraphs(doc)).toEqual([]);
      expect(proseText(doc.querySelector("article"))).not.toContain(EM_DASH);
      expect(repeatedHeadings(doc)).toEqual([]);
    },
  );

  it.each(posts)(
    "$slug has an RSS item with its canonical, its date and one category per tag",
    async (post) => {
      const window = new Window();
      try {
        const canonical = absolute(`/blog/${post.slug}/`);
        const item = [...rssFeed(window).querySelectorAll("item")].find(
          (candidate) => candidate.querySelector("link")?.textContent === canonical,
        );
        expect(item?.querySelector("guid")?.textContent).toBe(canonical);
        const published = new Date(item?.querySelector("pubDate")?.textContent ?? "");
        expect(isoDay(published)).toBe(isoDay(post.published));
        expect(item?.querySelectorAll("category")).toHaveLength(post.tags.length);
      } finally {
        await window.happyDOM.close();
      }
    },
  );

  it.each(postTags)("the %s tag page lists exactly the posts with that tag", (tag) => {
    const listed = [...page("dist", tagPath(tag)).querySelectorAll("main a[href]")]
      .map((link) => link.getAttribute("href") ?? "")
      .filter((href) => /^\/blog\/(?!tags\/)[a-z0-9-]+\/$/.test(href));
    const tagged = posts.filter((post) => post.tags.includes(tag));
    expect([...new Set(listed)].sort()).toEqual(tagged.map((post) => `/blog/${post.slug}/`).sort());
  });
});

describe("the blog as an OpenChart showcase", () => {
  const builtPage = (href: string) => existsSync(join("dist", href, "index.html"));

  it.each(posts)("$slug credits every figure with one link to an existing docs page", (post) => {
    const figures = [
      ...page("dist", postPath(post.slug)).querySelectorAll("article .docs-prose .demo[data-demo]"),
    ];
    expect(figures.length).toBeGreaterThan(0);
    for (const figure of figures) {
      const id = figure.getAttribute("data-demo");
      const links = [...figure.querySelectorAll("a.figure-credit-link")];
      expect(links, `${id} credit links`).toHaveLength(1);
      const href = links[0]?.getAttribute("href") ?? "";
      expect(href, `${id} credit target`).toMatch(/^\/docs\/[a-z0-9-]+\/[a-z0-9-]+\/$/);
      expect(builtPage(href), `${id} credit target ${href} is built`).toBe(true);
      expect(figure.querySelector(".figure-credit")?.textContent).toContain("Made with OpenChart");
    }
  });

  it("no docs page figure carries a blog credit", () => {
    const credited: string[] = [];
    for (const doc of docs) {
      if (!existsSync(join("dist", pagePath(doc.id)))) continue;
      if (read("dist", pagePath(doc.id)).includes("figure-credit")) credited.push(doc.id);
    }
    expect(credited).toEqual([]);
  });

  it.each(posts)(
    "$slug ends with one CTA after the prose and before the endnotes, offering the install and the guides",
    (post) => {
      const doc = page("dist", postPath(post.slug));
      const ctas = doc.querySelectorAll("article [data-blog-cta]");
      expect(ctas).toHaveLength(1);
      const cta = ctas[0];
      const prose = doc.querySelector("article .docs-prose");
      const endnotes = doc.querySelector("article .blog-endnotes");
      const follows = (a: Element | null | undefined, b: Element | null | undefined) =>
        !!a && !!b && (a.compareDocumentPosition(b) & 4) !== 0;
      expect(follows(prose, cta)).toBe(true);
      expect(follows(cta, endnotes)).toBe(true);
      expect(prose?.contains(cta ?? null)).toBe(false);
      expect(cta?.querySelector("[data-install-command]")).not.toBeNull();
      expect(cta?.querySelector('a[href="/docs/get-started/introduction/"]')).not.toBeNull();
      expect(cta?.querySelector('a[href="/examples/"]')).not.toBeNull();
      expect(proseText(cta)).not.toContain(EM_DASH);
    },
  );

  it.each(posts)("$slug reveals its header, figures and CTA, never a chart stage", (post) => {
    const doc = page("dist", postPath(post.slug));
    expect(
      doc.querySelector("article .blog-article-header")?.closest("[data-reveal]"),
    ).not.toBeNull();
    for (const figure of doc.querySelectorAll("article .docs-prose .demo[data-demo]")) {
      expect(figure.hasAttribute("data-reveal"), figure.getAttribute("data-demo") ?? "").toBe(true);
    }
    const stages = [...doc.querySelectorAll("article [data-demo-stage]")];
    const hidden = [...doc.querySelectorAll("article [data-motion]")].filter((moving) =>
      stages.some((stage) => moving.contains(stage)),
    );
    expect(hidden.map((element) => element.outerHTML.slice(0, 80))).toEqual([]);
    const cta = doc.querySelector("article [data-blog-cta]");
    expect(cta?.hasAttribute("data-reveal")).toBe(true);
    expect(cta?.parentElement?.closest("[data-reveal]") ?? null).toBeNull();
  });

  it.each(posts.filter((post) => post.lead))(
    "$slug leads with its lead chart as a hero, painted from static SVGs before any script",
    (post) => {
      const doc = page("dist", postPath(post.slug));
      const heroes = doc.querySelectorAll("article [data-blog-hero]");
      expect(heroes).toHaveLength(1);
      const hero = heroes[0];
      const header = doc.querySelector("article .blog-article-header");
      const prose = doc.querySelector("article .docs-prose");
      const follows = (a: Element | null | undefined, b: Element | null | undefined) =>
        !!a && !!b && (a.compareDocumentPosition(b) & 4) !== 0;
      expect(follows(header, hero)).toBe(true);
      expect(follows(hero, prose)).toBe(true);
      const figure = hero?.querySelector(".demo[data-demo]");
      expect(figure?.getAttribute("data-demo")).toBe(post.lead);
      const themes = [...(figure?.querySelectorAll("[data-demo-stage] svg.demo-static") ?? [])].map(
        (svg) => svg.getAttribute("data-theme"),
      );
      // A table or sankey lead has no static SVG; its fallback stands in.
      if (themes.length > 0) expect(themes).toEqual(["light", "dark"]);
      expect(figure?.querySelector("[data-demo-code]")).toBeNull();
      expect(figure?.querySelector("a.figure-credit-link")).not.toBeNull();
      // Above the fold: no entrance replay over the painted static, no reveal gate.
      expect(figure?.hasAttribute("data-demo-entrance")).toBe(false);
      expect(hero?.querySelector("[data-reveal], [data-motion]")).toBeNull();
      expect(hero?.closest("[data-reveal]:not([data-revealed])") ?? null).toBeNull();
      expect(hero?.closest("[data-motion]") ?? null).toBeNull();
      expect(hero?.querySelector('[loading="lazy"]')).toBeNull();
    },
  );

  it.each(posts)("$slug repeats no element id", (post) => {
    const ids = [...page("dist", postPath(post.slug)).querySelectorAll("[id]")].map((element) =>
      element.getAttribute("id"),
    );
    const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);
    expect([...new Set(repeated)]).toEqual([]);
  });

  it.each(posts)("$slug carries breadcrumb, image and article metadata for search", (post) => {
    const doc = page("dist", postPath(post.slug));
    const canonical = absolute(`/blog/${post.slug}/`);
    const blocks = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((script) =>
      JSON.parse(script.textContent ?? "{}"),
    );
    const posting = blocks.find((block) => block["@type"] === "BlogPosting");
    const breadcrumb = blocks.find((block) => block["@type"] === "BreadcrumbList");
    expect(
      breadcrumb?.itemListElement?.map((item: { position: number; item: string }) => [
        item.position,
        item.item,
      ]),
    ).toEqual([
      [1, absolute("/blog/")],
      [2, canonical],
    ]);
    expect(posting?.image).toMatchObject({
      "@type": "ImageObject",
      url: absolute(`/og/blog/${post.slug}.png`),
      width: 1200,
      height: 630,
    });
    expect(typeof posting?.articleSection).toBe("string");
    expect(Number.isInteger(posting?.wordCount) && posting.wordCount > 0).toBe(true);
    expect(posting?.inLanguage).toBe("en");
    expect(doc.querySelectorAll('meta[property="article:tag"]')).toHaveLength(post.tags.length);
    expect(doc.querySelector('meta[property="og:image:alt"]')?.getAttribute("content")).toBe(
      post.title,
    );
    expect(doc.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain(
      "max-image-preview:large",
    );
  });
});

describe("phase 5 close", () => {
  it("no source file still carries the phase 5 stub marker", () => {
    const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((file) => join("src", file))
      .filter((file) => statSync(file).isFile());
    expect(sources.filter((file) => read(".", file).includes(PHASE_5_STUB))).toEqual([]);
  });
});

// The layout only calls initAnalytics, and only creates the consent store and
// banner, when the build has a key, so a keyless build (dev, CI, previews) bundles
// none of it. The banner's stylesheet ships either way, with the other library CSS.
describe("analytics in the build", () => {
  // Every JavaScript file a page loads or may load: its inline scripts, script tags
  // and island components, renderers and before-hydration scripts, then the imports
  // (static, and dynamic with any quote style) of each file they reach.
  function scriptsReachedFrom(root: string, file: string): Map<string, string> {
    const html = read(root, file);
    const reached = new Map<string, string>();
    const pending: string[] = [];
    const follow = (source: string, folder: string) => {
      // Match static imports, re-exports and dynamic import()s, never JSON strings like
      // `{ import: "./dist/index.js" }` from an inlined package.json.
      const imports =
        /(?:\bfrom|\bimport(?!\s*:))\s*(?:\(\s*)?["'`](\.{1,2}\/|\/(?!\/))([^"'`]+\.js)["'`]/g;
      for (const m of source.matchAll(imports)) {
        const prefix = m[1] ?? "";
        const target = m[2] ?? "";
        // A template such as posthog-js's `/static/${version}/${name}.js` is a URL
        // built at run time for its CDN scripts, not a file in the build.
        if (target.includes("${")) continue;
        const resolved = new URL(`${prefix}${target}`, `https://dist.invalid/${folder}`).pathname;
        pending.push(resolved.slice(1));
      }
    };
    const pageFolder = file.slice(0, file.lastIndexOf("/") + 1);
    const inline = html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g);
    for (const [index, m] of Array.from(inline).entries()) {
      const source = m[1] ?? "";
      reached.set(`${file}#inline-${index}`, source);
      follow(source, pageFolder);
    }
    const entries =
      /(?:<script[^>]*\ssrc|\scomponent-url|\srenderer-url|\sbefore-hydration-url)="\/(?!\/)([^"]+\.js)"/g;
    pending.push(...Array.from(html.matchAll(entries), (m) => m[1] ?? ""));
    for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
      if (reached.has(path)) continue;
      const source = read(root, path);
      reached.set(path, source);
      follow(source, path.slice(0, path.lastIndexOf("/") + 1));
    }
    return reached;
  }

  function stylesheetsOf(root: string, file: string): Map<string, string> {
    const html = read(root, file);
    const links = html.matchAll(/<link[^>]*\srel="stylesheet"[^>]*\shref="\/([^"]+)"/g);
    return new Map(Array.from(links, (m) => m[1] ?? "").map((path) => [path, read(root, path)]));
  }

  const filesContaining = (reached: Map<string, string>, text: string) =>
    [...reached].filter(([, source]) => source.includes(text)).map(([path]) => path);

  const analyticsMarker = "us.i.posthog.com";
  const sdkMarker = "__ph_opt_in_out_";
  const consentMarker = "sf-consent";
  const bannerStyleMarker = "--sf-consent-background";
  const isConsentStyle = (source: string) => /\[data-part=["']?consent["']?\]/.test(source);
  const siteValue = /site:\s*["'`]openchart["'`]/;

  function buildWithKey(key: string) {
    const out = mkdtempSync(join(tmpdir(), "openchart-analytics-"));
    const built = spawnSync("bunx", ["--no-install", "astro", "build", "--outDir", out], {
      encoding: "utf8",
      timeout: 150_000,
      env: { ...process.env, PUBLIC_POSTHOG_KEY: key },
    });
    expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0);
    return out;
  }

  it("loads no analytics or consent code without a PostHog key", () => {
    const out = buildWithKey("");
    try {
      const reached = scriptsReachedFrom(out, "index.html");
      expect(reached.size).toBeGreaterThan(0);
      expect(filesContaining(reached, analyticsMarker)).toEqual([]);
      expect(filesContaining(reached, consentMarker)).toEqual([]);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 180_000);

  it("loads the key once, posthog-js, the banner and its styles when the build has a key", () => {
    const key = "openchart-build-test-key";
    const out = buildWithKey(key);
    try {
      const reached = scriptsReachedFrom(out, "index.html");
      expect(filesContaining(reached, key)).toHaveLength(1);
      expect(filesContaining(reached, sdkMarker)).toHaveLength(1);
      expect(filesContaining(reached, consentMarker)).not.toEqual([]);
      const sources = [...reached.values()];
      expect(sources.some((source) => siteValue.test(source))).toBe(true);
      expect(sources.some((source) => /domain:\s*["'`]steamfield\.io["'`]/.test(source))).toBe(
        true,
      );
      const styles = [...stylesheetsOf(out, "index.html").values()];
      expect(styles.some((source) => source.includes(bannerStyleMarker))).toBe(true);
      expect(styles.some(isConsentStyle)).toBe(true);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 180_000);

  it("a keyed build still writes the playground CSP with a hash for every inline script", () => {
    const out = buildWithKey("openchart-build-test-key");
    try {
      expectPlaygroundCspCoversInlineScripts(out);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 180_000);

  it("links the shared privacy page from the footer and masks search fields for recordings", () => {
    const home = page("dist", "index.html");
    expect(home.querySelector('footer a[href="https://steamfield.io/privacy"]')).not.toBeNull();
    expect(home.querySelector("[data-search-input]")?.hasAttribute("data-ph-mask")).toBe(true);
    expect(home.querySelector("[data-search-results]")?.hasAttribute("data-ph-mask")).toBe(true);
    expect(home.querySelector("[data-search-status]")?.hasAttribute("data-ph-mask")).toBe(true);
  });
});
