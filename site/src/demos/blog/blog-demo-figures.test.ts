/**
 * Every figure a blog post shows, drawn the way Demo.astro draws it on a post: each
 * registered `blog/` demo sets its stage height, and its stage holds a light and then
 * a dark static drawing at the article's wide width (a second pair for phones when it
 * has a phone height), or, for the kinds with no static renderer, the line saying the
 * chart is drawn in the browser. Spec validation for every demo is in catalog.test.ts.
 */
import { describe, expect, it } from "vitest";
import { blogFigure } from "../../lib/demo/blog-figure";
import { demoFigureHtml } from "../../lib/demo/figure";
import { allDemos } from "../registry";

/** The article's wide column, which a post's statics lay out at unless the demo sets a width. */
const ARTICLE_WIDTH = 1024;

/** Blog figures whose kind (sankey, table) has no static renderer. */
const DRAWN_IN_THE_BROWSER = new Set([
  "blog/economies-table",
  "blog/energy-sankey-electricity",
  "blog/energy-sankey-full",
]);

const blogDemos = allDemos().filter((demo) => demo.id.startsWith("blog/"));

/** The stage markup of the figure as a post renders it. */
async function postStage(demo: (typeof blogDemos)[number]): Promise<string> {
  const html = await demoFigureHtml({
    id: demo.id,
    spec: demo.spec,
    title: demo.title,
    source: demo.source,
    caption: demo.caption,
    height: demo.height ?? Number.NaN,
    phoneHeight: demo.phoneHeight,
    entrance: demo.entrance ?? true,
    tabs: false,
    static: demo.static ?? true,
    pageTheme: demo.pageTheme ?? true,
    width: demo.width,
    mount: demo.mount,
    controls: demo.controls,
    blog: blogFigure(demo.id, demo.spec),
  });
  const stage = /<div class="demo-stage"[\s\S]*?<\/figure>/.exec(html)?.[0];
  if (!stage) throw new Error(`${demo.id} rendered no stage`);
  return stage;
}

/** The theme and layout width of each static drawing's root, in order. Tile maps set their own height. */
function staticDrawings(stage: string): { theme: string; width: number }[] {
  return [...stage.matchAll(/<svg\b[^>]*\bclass="demo-static[^"]*"[^>]*>/g)].map(([tag]) => ({
    theme: /\bdata-theme="([^"]*)"/.exec(tag)?.[1] ?? "",
    width: Number(/\bviewBox="0 0 (\S+) /.exec(tag)?.[1]),
  }));
}

describe("blog post figures", () => {
  it("cover every post's demos, including the three drawn only in the browser", () => {
    expect(blogDemos.length).toBeGreaterThan(80);
    expect(blogDemos.map(({ id }) => id)).toEqual(
      expect.arrayContaining([...DRAWN_IN_THE_BROWSER]),
    );
  });

  it.each(blogDemos.filter(({ id }) => !DRAWN_IN_THE_BROWSER.has(id)).map((d) => [d.id, d]))(
    "%s draws a light and a dark static figure at the post's width",
    async (_id, demo) => {
      expect(demo.height).toBeTypeOf("number");
      const stage = await postStage(demo);

      const drawings = staticDrawings(stage);
      const wide = { width: demo.width ?? ARTICLE_WIDTH };
      expect(drawings.slice(0, 2)).toEqual([
        { theme: "light", ...wide },
        { theme: "dark", ...wide },
      ]);
      expect(drawings.map(({ theme }) => theme)).toEqual(
        demo.phoneHeight === undefined ? ["light", "dark"] : ["light", "dark", "light", "dark"],
      );
      expect(stage).not.toContain("data-demo-placeholder");
    },
  );

  it.each([...DRAWN_IN_THE_BROWSER].map((id) => [id, blogDemos.find((demo) => demo.id === id)]))(
    "%s holds the line saying the chart is drawn in the browser",
    async (_id, demo) => {
      if (!demo) throw new Error(`${_id} is not registered`);
      expect(demo.height).toBeTypeOf("number");
      const stage = await postStage(demo);

      expect(staticDrawings(stage)).toEqual([]);
      expect(stage).toContain(
        `<p class="demo-placeholder" data-demo-placeholder>${demo.title}. This chart is drawn in the browser.</p>`,
      );
    },
  );
});
