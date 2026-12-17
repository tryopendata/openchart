/**
 * Acceptance tests that need a build of their own beside dist/: a copy of the site with one
 * docs page added and the PostHog key explicitly unset, and the real site built with a key.
 * Each build runs once, when the first test that reads it starts, and its folder is removed
 * after this file's tests whether they pass or fail. Both builds live in this one file so
 * they run one after the other: Vitest runs test files in parallel, and two Astro builds at
 * once would compete for the CPU their timeouts are sized for and for the shared
 * node_modules. `make build` runs this file with the other build suites.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, it as base, describe, expect } from "vitest";
import {
  absolute,
  BAR,
  expectPlaygroundCspCoversInlineScripts,
  figureSharedRefs,
  freeClosedPages,
  page,
  pagePath,
  read,
  sharedJson,
} from "./build.test-support";

/** The PostHog key the keyed build ships: never a real project's key. */
const BUILD_KEY = "openchart-build-test-key";

/**
 * A key in the probe copy's own `.env`, standing in for a developer's local env file. The
 * probe build unsets the key explicitly, which must win over it.
 */
const LOCAL_ENV_KEY = "openchart-local-env-key";

/** The probe page's demo rows: 24 rows of about 4 KB each, past the shared-file threshold. */
const PROBE_ROWS = Array.from({ length: 24 }, (_, x) => ({
  x,
  y: x ** 2,
  note: "a".repeat(4_200),
}));

const PROBE_SPEC = {
  mark: "point",
  data: PROBE_ROWS,
  encoding: {
    x: { field: "x", type: "quantitative" },
    y: { field: "y", type: "quantitative" },
  },
};

/** One new catalog page: a heading, a paragraph and a json demo fence, first in its section. */
const PROBE_PAGE =
  "---\ntitle: Probe page\ndescription: Checks that a new page is wired in.\nsection: comparison\norder: -1000\n---\n\n## Probe heading\n\nProbe body.\n" +
  `\n\`\`\`json demo\n${JSON.stringify(PROBE_SPEC)}\n\`\`\`\n`;

/** Runs `astro build` in a site folder with these variables over the inherited ones. */
function astroBuild(cwd: string, env: Record<string, string>, outDir?: string) {
  const args = ["--no-install", "astro", "build", ...(outDir ? ["--outDir", outDir] : [])];
  const built = spawnSync("bunx", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 150_000,
  });
  if (built.error) throw built.error;
  expect(built.status, `${built.stdout}\n${built.stderr}`).toBe(0);
}

const it = base.extend("siteDir", { scope: "file" }, resolve(".")).extend<{
  $file: { probeDist: string; keyedDist: string };
}>({
  /** The probe copy's dist/: the site plus PROBE_PAGE, built with the key explicitly unset. */
  probeDist: [
    async ({ siteDir }, use) => {
      // A sibling of site/, not the OS temp dir: this workspace hoists most
      // dependencies to the repository root, which Node finds by walking up.
      const root = mkdtempSync(join(resolve(siteDir, ".."), ".site-probe-"));
      try {
        for (const entry of [
          "src",
          "public",
          "astro.config.mjs",
          "tsconfig.json",
          "package.json",
        ]) {
          cpSync(join(siteDir, entry), join(root, entry), { recursive: true });
        }
        symlinkSync(join(siteDir, "node_modules"), join(root, "node_modules"), "dir");
        writeFileSync(join(root, "src/content/docs/comparison/probe-page.mdx"), PROBE_PAGE);
        writeFileSync(join(root, ".env"), `PUBLIC_POSTHOG_KEY=${LOCAL_ENV_KEY}\n`);
        astroBuild(root, { OPENCHART_REPO_ROOT: resolve(siteDir, ".."), PUBLIC_POSTHOG_KEY: "" });
        await use(join(root, "dist"));
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    },
    { scope: "file" },
  ],
  /** The real site built with BUILD_KEY into a temporary folder. */
  keyedDist: [
    async ({ siteDir }, use) => {
      // Astro renames assets into outDir, so it must share a filesystem with the build.
      const out = mkdtempSync(join(siteDir, "..", ".site-probe-analytics-"));
      try {
        astroBuild(siteDir, { PUBLIC_POSTHOG_KEY: BUILD_KEY }, out);
        await use(out);
      } finally {
        rmSync(out, { recursive: true, force: true });
      }
    },
    { scope: "file" },
  ],
});

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

describe("adding a docs page", () => {
  it("is one file: navigation, pager, exports and sitemap pick it up", ({ probeDist: dist }) => {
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
    expect(JSON.parse(script?.textContent ?? "")).toEqual({ ...PROBE_SPEC, data: null });
    const [ref] = figureSharedRefs(script);
    if (!ref?.url) throw new Error("The probe demo fence has no shared file URL.");
    expect(JSON.parse(sharedJson(dist, probe, ref))).toEqual(PROBE_ROWS);
    expect(read(dist, "docs/comparison/probe-page.md")).toContain("Probe body.");
    expect(read(dist, "llms.txt")).toContain(absolute("/docs/comparison/probe-page.md"));
    expect(read(dist, "sitemap-0.xml")).toContain(absolute(href));
    expect(existsSync(join(dist, "og/docs/comparison/probe-page.png"))).toBe(true);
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

  it("loads no analytics or consent code without a PostHog key", ({ probeDist }) => {
    const reached = scriptsReachedFrom(probeDist, "index.html");
    expect(reached.size).toBeGreaterThan(0);
    expect(filesContaining(reached, analyticsMarker)).toEqual([]);
    expect(filesContaining(reached, consentMarker)).toEqual([]);
    expect(filesContaining(reached, LOCAL_ENV_KEY)).toEqual([]);
  }, 180_000);

  it("loads the key once, posthog-js, the banner and its styles when the build has a key", ({
    keyedDist,
  }) => {
    const reached = scriptsReachedFrom(keyedDist, "index.html");
    expect(filesContaining(reached, BUILD_KEY)).toHaveLength(1);
    expect(filesContaining(reached, sdkMarker)).toHaveLength(1);
    expect(filesContaining(reached, consentMarker)).not.toEqual([]);
    const sources = [...reached.values()];
    expect(sources.some((source) => siteValue.test(source))).toBe(true);
    expect(sources.some((source) => /domain:\s*["'`]steamfield\.io["'`]/.test(source))).toBe(true);
    const styles = [...stylesheetsOf(keyedDist, "index.html").values()];
    expect(styles.some((source) => source.includes(bannerStyleMarker))).toBe(true);
    expect(styles.some(isConsentStyle)).toBe(true);
  }, 180_000);

  it("a keyed build still writes the playground CSP with a hash for every inline script", ({
    keyedDist,
  }) => {
    expectPlaygroundCspCoversInlineScripts(keyedDist);
  }, 180_000);

  it("links the shared privacy page from the footer and masks search fields for recordings", () => {
    const home = page("dist", "index.html");
    expect(home.querySelector('footer a[href="https://steamfield.io/privacy"]')).not.toBeNull();
    expect(home.querySelector("[data-search-input]")?.hasAttribute("data-ph-mask")).toBe(true);
    expect(home.querySelector("[data-search-results]")?.hasAttribute("data-ph-mask")).toBe(true);
    expect(home.querySelector("[data-search-status]")?.hasAttribute("data-ph-mask")).toBe(true);
  });
});
