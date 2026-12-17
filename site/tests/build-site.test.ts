/**
 * Acceptance tests over the real build in dist/ for what every built page shares: internal links and anchors,
 * islands, the landing basics, robots and the 404 page, the playground CSP, the header and
 * footer, and the retired phase 5 stub marker.
 * `make build` runs them after `astro build`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { site } from "../src/config";
import { landingCopy } from "../src/landing/copy";
import {
  absolute,
  builtPages,
  expectPlaygroundCspCoversInlineScripts,
  freeClosedPages,
  htmlFiles,
  islandNames,
  page,
  read,
} from "./build.test-support";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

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

/** The marker phase 5 left in a lane's stub until its work was done; none may remain. */
const PHASE_5_STUB = "phase-5-stub";

/** Parses only a page's header, so a pass over every page never holds a parsed chart. */
function headerOf(window: Window, file: string): Document {
  const header = /<header\b[\s\S]*?<\/header>/.exec(read("dist", file))?.[0] ?? "";
  const parser = new window.DOMParser();
  return parser.parseFromString(`<body>${header}</body>`, "text/html") as unknown as Document;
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

describe("phase 5 close", () => {
  it("no source file still carries the phase 5 stub marker", () => {
    const sources = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((file) => join("src", file))
      .filter((file) => statSync(file).isFile());
    expect(sources.filter((file) => read(".", file).includes(PHASE_5_STUB))).toEqual([]);
  });
});
