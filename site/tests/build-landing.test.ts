/**
 * Acceptance tests over the real build in dist/ for the landing page: its sections and copy from copy.ts, what
 * it shows without JavaScript, and its HTML and up-front asset budgets.
 * `make build` runs them after `astro build`.
 */
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PIN_VIEWPORTS } from "../src/components/landing/styles/preset-pin";
import { DOCS_HOME, site } from "../src/config";
import { LANDING_SECTION_IDS, type LandingSectionId, landingCopy } from "../src/landing/copy";
import {
  buildHeroSpec,
  DEFAULT_HERO_FORM,
  DEFAULT_HERO_SPOTLIGHT,
  heroSpecDiff,
} from "../src/landing/hero";
import {
  freeClosedPages,
  htmlFiles,
  islandNames,
  MAX_OWN_ASSET_GZIP_BYTES,
  ownAssets,
  page,
  read,
  upFrontWeight,
} from "./build.test-support";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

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
