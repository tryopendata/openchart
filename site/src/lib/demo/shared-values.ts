/**
 * Moves bulky values out of an embedded spec. Figures reference the largest
 * values by URL, and intermediate values share an inline block per page.
 * The per-page record of written hashes is keyed by the page's `Astro.locals`,
 * which Astro creates fresh for each page it renders, static builds included.
 */
import { createHash } from "node:crypto";
import type { VizSpec } from "@opendata-ai/openchart-core";
import { foldTargets } from "./fold-targets";
import type { DemoSharedRef, SpecPath } from "./markup";

/**
 * Values shorter than this as JSON stay in the spec. A reference and its block
 * cost about 200 bytes, and a figure cannot know whether a later one on the page
 * will share its value, so only values well past that move out. A US state
 * atlas is about 15 KB, so several US maps on one page share one block.
 */
const SHARED_MIN_CHARS = 4_000;
/** The county state-line topology is about 33,000 JSON characters. It needs a file to fit the HTML cap. */
const EXTERNAL_MIN_CHARS = 30_000;

/** One shared value's hash and JSON text. */
export type SharedValue = { hash: string; json: string };

/** A spec split for embedding: its JSON with shared values left out, the references, and new blocks. */
export type SharedSplit = { specJson: string; refs: DemoSharedRef[]; values: SharedValue[] };

const writtenByPage = new WeakMap<object, Set<string>>();

/**
 * The hashes of the shared values already written on one page.
 *
 * @param page An object unique to the page's render, such as `Astro.locals`.
 */
export function pageSharedHashes(page: object): Set<string> {
  let written = writtenByPage.get(page);
  if (!written) {
    written = new Set();
    writtenByPage.set(page, written);
  }
  return written;
}

/** A copy of `root` with `null` at the path; only the containers along the path are copied. */
function withNullAt(root: unknown, path: SpecPath): unknown {
  const [key, ...rest] = path;
  if (key === undefined) return null;
  const copy = (Array.isArray(root) ? [...root] : { ...(root as object) }) as Record<
    string | number,
    unknown
  >;
  copy[key] = withNullAt(copy[key], rest);
  return copy;
}

const hashOf = (json: string) => createHash("sha256").update(json).digest("hex").slice(0, 16);

/** The static URL of a shared JSON file. */
export function sharedValueUrl(hash: string): string {
  return `/demo-data/${hash}.json`;
}

function isExternalSharedValue(json: string): boolean {
  return json.length >= EXTERNAL_MIN_CHARS;
}

/** Returns a file entry for JSON large enough to share by URL. */
export function externalSharedFile(json: string): SharedValue | undefined {
  if (isExternalSharedValue(json)) return { hash: hashOf(json), json };
}

/**
 * Lists the shared files a spec can reference, with their JSON ready to serve.
 *
 * @throws {FoldMarkerError} When the spec contains the text fold markers use.
 */
export function externalSharedValues(spec: VizSpec): SharedValue[] {
  return foldTargets(spec).flatMap(({ value }) => {
    const file = externalSharedFile(JSON.stringify(value));
    return file ? [file] : [];
  });
}

/**
 * Splits large values out of a figure's or tile's spec. When `written` is given,
 * it records inline blocks for the page. A tile references shared files too: a
 * wall of maps would otherwise inline every atlas past the HTML cap.
 *
 * @throws {FoldMarkerError} When the spec contains the text fold markers use.
 */
export function splitSharedValues(
  spec: VizSpec,
  written?: Set<string>,
  externalize = true,
): SharedSplit {
  let embedded: unknown = spec;
  const refs: DemoSharedRef[] = [];
  const values: SharedValue[] = [];
  for (const { paths, value } of foldTargets(spec)) {
    const json = JSON.stringify(value);
    if (json.length < SHARED_MIN_CHARS) continue;
    const external = externalize && isExternalSharedValue(json);
    if (!external && !written) continue;
    const hash = hashOf(json);
    for (const path of paths) {
      embedded = withNullAt(embedded, path);
      refs.push(external ? { path, hash, url: sharedValueUrl(hash) } : { path, hash });
    }
    if (external || written?.has(hash)) continue;
    written?.add(hash);
    values.push({ hash, json });
  }
  return { specJson: JSON.stringify(embedded), refs, values };
}
