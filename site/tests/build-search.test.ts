/**
 * Acceptance tests over the real build in dist/ for search: which built pages the Pagefind index counts and
 * marks, and that no page loads search code up front.
 * `make build` runs them after `astro build`.
 */
import { existsSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { build as esbuild } from "esbuild";
import { afterEach, describe, expect, it } from "vitest";
import { docsAreas } from "../src/config";
import { galleryEntries } from "../src/lib/gallery";
import {
  BAR,
  docs,
  entryPath,
  freeClosedPages,
  htmlFiles,
  MAX_OWN_ASSET_GZIP_BYTES,
  ownAssets,
  pagePath,
  postPath,
  posts,
  read,
  SAMPLE_POST,
  sectionsOf,
  upFrontWeight,
} from "./build.test-support";

// A test that reads a page or two runs synchronously, so the closes it queued finish here.
afterEach(freeClosedPages);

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
