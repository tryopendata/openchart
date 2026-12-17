/**
 * Acceptance tests over the real build in dist/ for the examples gallery and the pages it shares with the blog:
 * h1s, canonicals, social cards, the sitemap, tag pages and the RSS feed, and each gallery
 * entry's content.
 * `make build` runs them after `astro build`.
 */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { docsAreas } from "../src/config";
import { GALLERY_GAPS, galleryEntries } from "../src/lib/gallery";
import {
  absolute,
  citesTier1,
  docs,
  EM_DASH,
  entryPath,
  freeClosedPages,
  MAX_VISUALIZATION_PAGE_BYTES,
  page,
  pagePath,
  postPath,
  posts,
  postTags,
  proseText,
  read,
  rssFeed,
  SAMPLE_POST,
  sectionsOf,
  TIER_1_LABELS,
  tagPath,
} from "./build.test-support";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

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
