/**
 * Which demos open in the playground, and the link that opens them. Every
 * registry demo and every `json demo` fence in the published Markdown gets a
 * static spec file at `/playground/specs/<id>.json` (pages/playground/specs/);
 * the demo figure links to it. Both sides ask this module, so a link never
 * points at a file the build did not write. Fences are found by reading the
 * Markdown files from disk, not through `astro:content`, because the fence
 * plugin builds figures inside the Markdown processor, where content
 * collections are not available.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { VizSpec } from "@opendata-ai/openchart-core";
import { encodeSpecPayload } from "../../scripts/playground/link-codec";
import { shareState } from "../../scripts/playground/share-url";
import { repoDocsDir, repoPages } from "../repo-docs";
import { fenceDemoId } from "./dom-id";

/** The largest spec file the build writes, matching the playground's `?src=` limit. */
export const MAX_PLAYGROUND_SPEC_BYTES = 5 * 1024 * 1024;

const SPEC_DIR = "/playground/specs/";
const PLAYGROUND_PATH = "/playground/";
const FENCE_ID_PREFIX = "fence-";

/** The site's own Markdown that may hold fences, relative to the site directory (the build's working directory). */
const SITE_DOCS_DIR = "src/content/docs";
const BLOG_DIR = "src/content/blog";
const MARKDOWN_FILE = /\.mdx?$/;

/** The text of a demo's spec file: the whole spec, pretty-printed, with every value inline. */
export function playgroundSpecText(spec: VizSpec): string {
  return JSON.stringify(spec, null, 2);
}

/** Whether a spec file this size is written: the playground refuses a `?src=` body past 5 MB. */
export function fitsPlaygroundFile(specText: string): boolean {
  return new TextEncoder().encode(specText).byteLength <= MAX_PLAYGROUND_SPEC_BYTES;
}

/** The URL path of a demo's spec file, each id segment percent-encoded so any id stays one path. */
export function playgroundSpecPath(id: string): string {
  return `${SPEC_DIR}${id.split("/").map(encodeURIComponent).join("/")}.json`;
}

/**
 * The playground link for a demo. `theme=site` is added when the figure lays
 * the site's chart theme over the spec, and `renderer=canvas` when it mounts on
 * canvas, so the playground draws the chart the way the figure does.
 */
export function playgroundHref(input: {
  id: string;
  pageTheme: boolean;
  renderer?: "svg" | "canvas";
}): string {
  // The playground reads `src` with URLSearchParams, which decodes once; escaping
  // the path's own `%` keeps its encoded segments intact through that decode.
  const src = playgroundSpecPath(input.id).replaceAll("%", "%25");
  const theme = input.pageTheme ? "&theme=site" : "";
  const renderer = input.renderer === "canvas" ? "&renderer=canvas" : "";
  return `${PLAYGROUND_PATH}?src=${src}${theme}${renderer}`;
}

/** Standalone code examples have no registry entry. Use the playground's own share format. */
export async function exampleHref(spec: VizSpec): Promise<string | undefined> {
  const text = playgroundSpecText(spec);
  if (!fitsPlaygroundFile(text)) return undefined;
  const share = shareState(await encodeSpecPayload(text));
  return share.kind === "link" ? PLAYGROUND_PATH + share.hash : undefined;
}

/**
 * Whether the build writes a spec file for this figure. A fence figure has one
 * when its fence was found in the published Markdown; any other figure is a
 * registry demo, and every registry demo has one. Either way the file must fit
 * the size limit.
 */
export function hasPlaygroundSpec(id: string, spec: VizSpec): boolean {
  if (id.startsWith(FENCE_ID_PREFIX) && !fenceSpecs().has(id)) return false;
  return fitsPlaygroundFile(playgroundSpecText(spec));
}

/** One spec file the build writes: the demo id it is named for and its text. */
export type PlaygroundSpecFile = { id: string; text: string };

/**
 * The spec files to write: one per registry demo, given as id and spec, and
 * one per published fence, leaving out any past the size limit. A fence that
 * repeats a registry id cannot happen (fence ids start with "fence-"), and
 * two pages with the same fence share one file.
 */
export function playgroundSpecFiles(
  registry: Iterable<readonly [string, VizSpec]>,
): PlaygroundSpecFile[] {
  const specs = new Map<string, VizSpec>([...registry, ...fenceSpecs()]);
  return [...specs].flatMap(([id, spec]) => {
    const text = playgroundSpecText(spec);
    return fitsPlaygroundFile(text) ? [{ id, text }] : [];
  });
}

type OpenFence = { marker: string; indent: number; demo: boolean; lines: string[] };

const FENCE_OPEN = /^( *)(`{3,}|~{3,})(.*)$/;

/**
 * Whether a fence's info string marks a demo: language `json` and a bare
 * `demo` token, read outside quoted values, as the fence plugin reads it.
 */
function isDemoInfo(info: string): boolean {
  const [lang = "", ...rest] = info.trim().split(/\s+/);
  const bare = rest.join(" ").replace(/\w+="[^"]*"/g, " ");
  return lang === "json" && /(^|\s)demo(\s|$)/.test(bare);
}

/** Whether `line` closes a fence opened with `marker`: the same character, at least as many, nothing after. */
function closesFence(line: string, marker: string): boolean {
  const run = /^ *([`~]+)\s*$/.exec(line)?.[1];
  return run !== undefined && run[0] === marker[0] && run.length >= marker.length;
}

/** A content line with up to the fence's own indent removed, as Markdown does inside lists. */
function dedent(line: string, indent: number): string {
  const leading = /^ */.exec(line)?.[0].length ?? 0;
  return line.slice(Math.min(leading, indent));
}

/**
 * The trimmed bodies of the `json demo` fences in a Markdown or MDX source, in
 * order: the text the fence plugin reads and hashes into the figure id. Fences
 * nested inside another fence (an example of the syntax) are code, not demos.
 */
export function demoFenceBodies(markdown: string): string[] {
  const bodies: string[] = [];
  let open: OpenFence | undefined;
  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (open) {
      if (!closesFence(line, open.marker)) {
        open.lines.push(dedent(line, open.indent));
        continue;
      }
      if (open.demo) bodies.push(open.lines.join("\n").trim());
      open = undefined;
      continue;
    }
    const match = FENCE_OPEN.exec(line);
    if (!match) continue;
    const [, indent = "", marker = "", info = ""] = match;
    // A backtick fence's info string may not contain a backtick, so such a line is inline code.
    if (marker.startsWith("`") && info.includes("`")) continue;
    open = { marker, indent: indent.length, demo: isDemoInfo(info), lines: [] };
  }
  return bodies;
}

/**
 * The fence specs of one Markdown source by figure id. A fence whose body is
 * not JSON is left out: the fence plugin fails the build on it, and no file can
 * be written for it.
 */
export function fenceSpecsIn(markdown: string): Map<string, VizSpec> {
  const specs = new Map<string, VizSpec>();
  for (const body of demoFenceBodies(markdown)) {
    const spec = parseSpecOrSkip(body);
    if (spec) specs.set(fenceDemoId(body), spec);
  }
  return specs;
}

function parseSpecOrSkip(body: string): VizSpec | undefined {
  try {
    return JSON.parse(body) as VizSpec;
  } catch {
    // Not a recoverable spec; the fence plugin reports it with the file and line.
    return undefined;
  }
}

/** The published Markdown files that can hold fences: repo docs pages, site docs pages and blog posts. */
function publishedMarkdownFiles(): string[] {
  const repoDocs = [...repoPages().keys()].map((file) => join(repoDocsDir(), file));
  const siteDocs = markdownFilesUnder(resolve(SITE_DOCS_DIR), true);
  const posts = markdownFilesUnder(resolve(BLOG_DIR), false);
  return [...repoDocs, ...siteDocs, ...posts].sort();
}

function markdownFilesUnder(dir: string, recursive: boolean): string[] {
  return readdirSync(dir, { recursive })
    .map(String)
    .filter((file) => MARKDOWN_FILE.test(file))
    .map((file) => join(dir, file));
}

let fenceSpecsSnapshot: ReadonlyMap<string, VizSpec> | undefined;

/**
 * Every published `json demo` fence's spec by figure id, read on the first
 * call and reused for the rest of the build.
 *
 * @throws {InvalidRepoDocError} When a repo docs file's frontmatter cannot produce a page id.
 * @throws {DuplicatePageError} When two repo docs files resolve to the same page id.
 */
export function fenceSpecs(): ReadonlyMap<string, VizSpec> {
  if (fenceSpecsSnapshot) return fenceSpecsSnapshot;
  const specs = new Map<string, VizSpec>();
  for (const file of publishedMarkdownFiles()) {
    for (const [id, spec] of fenceSpecsIn(readFileSync(file, "utf8"))) specs.set(id, spec);
  }
  fenceSpecsSnapshot = specs;
  return specs;
}
