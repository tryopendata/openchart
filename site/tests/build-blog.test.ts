/**
 * Acceptance tests over the real build in dist/ for the blog posts: tier-1 figures, bylines, JSON-LD, RSS items,
 * tag pages, figure credits, the closing CTA and the lead hero.
 * `make build` runs them after `astro build`.
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { afterEach, describe, expect, it } from "vitest";
import { getDemo } from "../src/demos/registry";
import { fenceDemoId } from "../src/lib/demo/dom-id";
import { mdxToMarkdown } from "../src/lib/mdx-markdown";
import {
  absolute,
  citesTier1,
  docs,
  EM_DASH,
  freeClosedPages,
  isoDay,
  longParagraphs,
  page,
  pagePath,
  postPath,
  posts,
  postTags,
  proseText,
  read,
  repeatedHeadings,
  rssFeed,
  tagPath,
} from "./build.test-support";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

/** A figure as its demo module or its post's `json demo` fence declares it. */
type DeclaredFigure = { kind?: string; title: string; static: boolean; phone: boolean };

/** What a built figure holds: its stage count, its static drawings' themes in order, and its placeholder line. */
type FigureStage = { stages: number; themes: (string | null)[]; placeholder: string | null };

/** The spec types with no static renderer; their stage shows the drawn-in-the-browser line. */
const NO_STATIC_RENDERER = new Set(["table", "graph", "sankey"]);

/** The registered demo `id` as its module declares it. */
function declaredDemo(id: string): DeclaredFigure {
  const demo = getDemo(id);
  return {
    kind: (demo.spec as { type?: string }).type,
    title: demo.title,
    static: demo.static ?? true,
    phone: demo.phoneHeight !== undefined,
  };
}

/** The source post is independent of which figures survive in the built page. */
function postSource(slug: string): string {
  const file = [`${slug}.mdx`, `${slug}.md`].find((name) =>
    existsSync(join("src/content/blog", name)),
  );
  if (!file) throw new Error(`${slug} has no source file in src/content/blog`);
  return read("src/content/blog", file);
}

/** Read the tags with the Markdown exporter so examples in fenced code don't count. */
function declaredDemoIds(slug: string, source: string): string[] {
  const ids: string[] = [];
  mdxToMarkdown(slug, source, (id) => {
    ids.push(id);
    return id;
  });
  return ids;
}

function declaredFences(source: string): Map<string, DeclaredFigure> {
  const fences = source.matchAll(/^```json demo\b([^\n]*)\n([\s\S]*?)\n```$/gm);
  return new Map(
    [...fences].map(([, info = "", body = ""]) => [
      fenceDemoId(body.trim()),
      {
        kind: (JSON.parse(body) as { type?: string }).type,
        title: /\btitle="([^"]*)"/.exec(info)?.[1] ?? "Live example",
        static: true,
        phone: /\bphone-height=\d+\b/.test(info),
      },
    ]),
  );
}

/** One stage with the light then the dark drawing (twice with a phone pair), or the placeholder when there is no static. */
function expectedStage(figure: DeclaredFigure): FigureStage {
  if (!figure.static || NO_STATIC_RENDERER.has(figure.kind ?? "")) {
    return {
      stages: 1,
      themes: [],
      placeholder: `${figure.title}. This chart is drawn in the browser.`,
    };
  }
  const pair = ["light", "dark"];
  return { stages: 1, themes: figure.phone ? [...pair, ...pair] : pair, placeholder: null };
}

function builtStage(figure: Element): FigureStage {
  const stages = [...figure.querySelectorAll("[data-demo-stage]")];
  const stage = stages[0];
  return {
    stages: stages.length,
    themes: [...(stage?.querySelectorAll("svg.demo-static") ?? [])].map((svg) =>
      svg.getAttribute("data-theme"),
    ),
    placeholder: stage?.querySelector("p[data-demo-placeholder]")?.textContent ?? null,
  };
}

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

  it.each(posts)(
    "$slug draws every figure's stage as its demo or fence declares: both static themes, or the drawn-in-the-browser line",
    (post) => {
      const figures = [
        ...page("dist", postPath(post.slug)).querySelectorAll(
          "article .docs-prose .demo[data-demo]",
        ),
      ];
      expect(figures.length).toBeGreaterThan(0);
      const source = postSource(post.slug);
      const fences = declaredFences(source);
      const ids = figures.map((figure) => figure.getAttribute("data-demo") ?? "");
      expect(ids.filter((id) => !id.startsWith("fence-"))).toEqual(
        declaredDemoIds(post.slug, source),
      );
      expect(ids.filter((id) => id.startsWith("fence-")).sort()).toEqual([...fences.keys()].sort());
      const declared = (id: string) => {
        if (!id.startsWith("fence-")) return declaredDemo(id);
        const fence = fences.get(id);
        if (!fence) throw new Error(`${post.slug}: figure ${id} matches no json demo fence`);
        return fence;
      };
      expect(figures.map((figure, index) => [ids[index], builtStage(figure)])).toEqual(
        ids.map((id) => [id, expectedStage(declared(id))]),
      );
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
    "$slug leads with its lead chart as a hero, painted before any script from its static SVGs or its placeholder line",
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
      const figures = hero?.querySelectorAll(".demo[data-demo]") ?? [];
      expect(figures).toHaveLength(1);
      const figure = figures[0];
      if (!figure) throw new Error(`${post.slug} hero holds no figure`);
      expect(figure.getAttribute("data-demo")).toBe(post.lead);
      // A table or sankey lead has no static SVG; its placeholder line stands in.
      expect(builtStage(figure)).toEqual(expectedStage(declaredDemo(post.lead ?? "")));
      expect(figure.querySelector("[data-demo-code]")).toBeNull();
      expect(figure.querySelector("a.figure-credit-link")).not.toBeNull();
      // Above the fold: no entrance replay over the painted static, no reveal gate.
      expect(figure.hasAttribute("data-demo-entrance")).toBe(false);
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
