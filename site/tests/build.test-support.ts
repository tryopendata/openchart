/**
 * Shared setup for the build acceptance tests (`tests/build-*.test.ts`), which read the
 * real build in dist/ after `astro build`. It parses built pages with a bounded memory
 * cost, lists the published docs pages and blog posts from their source files (never from
 * the build), and holds the measures and parsers more than one suite reads.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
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
import { Window } from "happy-dom";
import { expect } from "vitest";
import { parse as parseYaml } from "yaml";
import { docsAreas, site } from "../src/config";
import { statePopulation } from "../src/demos/blog/when-to-use-a-bar-chart-race";
import { sourceOf } from "../src/demos/source";
import type { DemoSharedRef } from "../src/lib/demo/markup";
import { mdxToMarkdown } from "../src/lib/mdx-markdown";

export const read = (root: string, path: string) => readFileSync(join(root, path), "utf8");

export function figureSharedRefs(script: Element | null | undefined): DemoSharedRef[] {
  return JSON.parse(script?.getAttribute("data-demo-shared-refs") ?? "[]");
}

export function sharedJson(root: string, doc: Document, ref: DemoSharedRef): string {
  if (ref.url !== undefined) return read(root, ref.url);
  return doc.querySelector(`script[data-demo-shared="${ref.hash}"]`)?.textContent ?? "";
}

/**
 * The most recently parsed pages, each in its own happy-dom window. A parsed
 * page with inline chart SVGs takes tens of megabytes, and a window keeps every
 * document parsed in it, so one shared window passed Node's 4 GB heap. Only the
 * last few pages stay, and a dropped page's window is closed to free it; the
 * link check in build-site.test.ts keeps the ids it reads in `idsCache` instead.
 */
const MAX_PARSED_PAGES = 8;
const parsed = new Map<string, { window: Window; document: Document }>();
/** The closes of windows `page` dropped, not yet awaited. */
const closing: Promise<void>[] = [];
export function page(root: string, path: string): Document {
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
    closing.push(oldest[1].window.happyDOM.close());
  }
  return entry.document;
}

export const absolute = (path: string) => new URL(path, site.url).href;
export const pagePath = (id: string) => `docs/${id}/index.html`;

const frontmatter = (source: string, key: string) =>
  new RegExp(`^${key}:\\s*["']?(.+?)["']?\\s*$`, "m").exec(source.split("\n---")[0] ?? "")?.[1];

/** A published page as its source file declares it, with the file's text for source checks. */
type SourceDoc = { id: string; title: string; file: string; source: string };

/**
 * Every published page: site pages under src/content/docs, and the repository's
 * docs Markdown, in docs/ and one folder down, that declares a section.
 */
export function sourceDocs(root = "."): SourceDoc[] {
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

export function htmlFiles(root: string) {
  return readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) =>
    file.endsWith(".html"),
  );
}

/**
 * Resolves once happy-dom has closed every window `page` dropped, so their memory can be
 * freed. Each suite awaits it after every test; a close that fails fails the test.
 */
export async function freeClosedPages(): Promise<void> {
  await Promise.all(closing.splice(0));
}

/**
 * Every built HTML page under root that `include` accepts, parsed one at a
 * time, waiting after each until the windows of dropped pages are closed.
 */
export async function* builtPages(root: string, include: (file: string) => boolean = () => true) {
  for (const file of htmlFiles(root).filter(include)) {
    yield { file, doc: page(root, file) };
    await freeClosedPages();
  }
}

export function islandNames(root: string, path: string) {
  return [...page(root, path).querySelectorAll("astro-island")].map(
    (island) => JSON.parse(island.getAttribute("opts") ?? "{}").name as string,
  );
}

export const docs = sourceDocs();

/** Read the tags with the Markdown exporter so examples in fenced code don't count. */
export function declaredDemoIds(slug: string, source: string): string[] {
  const ids: string[] = [];
  mdxToMarkdown(slug, source, (id) => {
    ids.push(id);
    return id;
  });
  return ids;
}

/** Check the full list so losing a figure still fails on a page that has several left. */
export function catalogFigures(doc: Document, id: string) {
  const source = docs.find((entry) => entry.id === id)?.source;
  if (!source) throw new Error(`Missing source for ${id}`);
  const declared = declaredDemoIds(id, source);
  expect(declared.length).toBeGreaterThanOrEqual(3);
  const figures = [...doc.querySelectorAll(".docs-prose .demo[data-demo]")];
  expect(figures.map((figure) => figure.getAttribute("data-demo"))).toEqual(declared);
  return figures;
}

export const BAR = "comparison/bar";
export const GETTING_STARTED = "get-started/getting-started";
/** A catalog page carries several demos; past this its HTML is too slow on a phone connection. */
export const MAX_VISUALIZATION_PAGE_BYTES = 500_000;

export const PARAGRAPH_WORD_LIMIT = 90;
export const sectionsOf = (areaId: string): readonly string[] =>
  docsAreas.find((area) => area.id === areaId)?.sections.map(({ id }) => id) ?? [];

/** Prose paragraphs over the word limit. */
export function longParagraphs(doc: Document): string[] {
  return [...doc.querySelectorAll("article .docs-prose > p")]
    .map((paragraph) => (paragraph.textContent ?? "").trim())
    .filter((text) => text.split(/\s+/).length > PARAGRAPH_WORD_LIMIT);
}

/** h2 and h3 texts that appear more than once in the article. */
export function repeatedHeadings(doc: Document): string[] {
  const headings = [...(doc.querySelector("article")?.querySelectorAll("h2, h3") ?? [])].map(
    (heading) => (heading.textContent ?? "").trim(),
  );
  return headings.filter((text, index) => headings.indexOf(text) !== index);
}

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
export const MAX_OWN_ASSET_GZIP_BYTES = 174_000;

/** The gzipped size of a page's up-front assets plus its inline code, with a per-file report. */
export function upFrontWeight(file: string): { total: number; report: string } {
  const assets = [...ownAssets(file)];
  const sizes = assets.map((path) => gzipSync(readFileSync(join("dist", path))).byteLength);
  const inline = gzipSync(inlineCode(read("dist", file))).byteLength;
  const total = sizes.reduce((sum, size) => sum + size, inline);
  const report = assets.map((path, index) => `${sizes[index]} ${path}`).join("\n");
  return { total, report: `${file}: ${total} bytes\n${report}\n${inline} inline` };
}

/**
 * The scripts and stylesheets a page loads up front, as paths under dist/: its
 * script, stylesheet and modulepreload links, each island's component and
 * renderer, and everything those import statically. A dynamic `import()` is a
 * lazy chunk and is not followed.
 */
export function ownAssets(file: string): Set<string> {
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

/** The sample post lane d writes. */
export const SAMPLE_POST = "how-to-chart-a-temperature-anomaly";
export const EM_DASH = "—";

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

export const posts = sourcePosts().filter((post) => !post.draft);
export const postTags = [...new Set(posts.flatMap((post) => post.tags))];
export const isoDay = (date: Date) => date.toISOString().slice(0, 10);
export const entryPath = (slug: string) => `examples/${slug}/index.html`;
export const postPath = (slug: string) => `blog/${slug}/index.html`;
export const tagPath = (tag: string) => `blog/tags/${tag}/index.html`;

/** The source label of each tier-1 dataset: the only data the gallery and the blog may draw. */
export const TIER_1_LABELS = [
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
export function citesTier1(figure: Element): boolean {
  const caption = figure.querySelector("figcaption")?.textContent ?? "";
  return TIER_1_LABELS.some((label) => caption.includes(`Source: ${label}`));
}

/** An element's text outside demo figures and code blocks: the prose a reader reads. */
export function proseText(element: Element | null | undefined): string {
  if (!element) return "";
  const copy = element.cloneNode(true) as Element;
  for (const node of copy.querySelectorAll(".demo, pre")) node.remove();
  return copy.textContent ?? "";
}

/** Parses the RSS feed as XML. */
export function rssFeed(window: Window): Document {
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
export function expectPlaygroundCspCoversInlineScripts(root: string) {
  const sources = playgroundScriptSources(root);
  const hashes = inlineScriptHashes(root, "playground/index.html");
  expect(sources).toContain("'self'");
  expect(sources).toContain("https://us-assets.i.posthog.com");
  for (const hash of hashes) expect(sources, hash).toContain(hash);
}
