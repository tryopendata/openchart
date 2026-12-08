/**
 * Reads a demo figure's spec back from the page: the embedded spec JSON, with
 * each shared value filled in from an inline block or a JSON file, and the
 * host options written beside it. The live mount
 * and the Copy buttons both read specs here.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import type { DemoMountOptions } from "../demos/types";
import { DEMO_ATTR, type DemoSharedRef } from "../lib/demo/markup";
import { setValueAt } from "../lib/demo/spec-path";

/** Thrown when a figure's spec, or a shared value it references, is missing from the page. */
export class DemoSpecError extends Error {}

/** Thrown when a referenced JSON file cannot be loaded. */
export class DemoDataError extends DemoSpecError {}

const filesByPage = new WeakMap<Document, Map<string, Promise<object> | object>>();
const reported = new WeakSet<DemoDataError>();

/** Reports a demo error, once per failed shared file even if several figures use it. */
export function reportDemoError(context: string, error: unknown): void {
  if (error instanceof DemoDataError) {
    if (reported.has(error)) return;
    reported.add(error);
  }
  console.error(context, error);
}

async function fetchSharedValue(url: string): Promise<object> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const value: unknown = await response.json();
    if (typeof value !== "object" || value === null) {
      throw new Error("Expected a JSON object or array.");
    }
    return value;
  } catch (cause) {
    throw new DemoDataError(`Could not load demo data from ${url}.`, { cause });
  }
}

function loadSharedFile(doc: Document, url: string): Promise<object> | object {
  let files = filesByPage.get(doc);
  if (!files) {
    files = new Map();
    filesByPage.set(doc, files);
  }
  const existing = files.get(url);
  if (existing) return existing;
  const pending = fetchSharedValue(url).then((value) => {
    files.set(url, value);
    return value;
  });
  files.set(url, pending);
  return pending;
}

/**
 * Starts the missing requests for a spec's shared files, or returns undefined if all are ready.
 *
 * @throws {DemoDataError} When a referenced JSON file cannot be loaded.
 */
export function loadSharedValues(
  refs: readonly DemoSharedRef[],
  doc: Document,
): Promise<void> | undefined {
  const pending = refs.flatMap(({ url }) => {
    if (url === undefined) return [];
    const file = loadSharedFile(doc, url);
    return file instanceof Promise ? [file] : [];
  });
  if (pending.length > 0) return Promise.all(pending).then(() => undefined);
}

function sharedValue(doc: Document, hash: string): unknown {
  // Hashes are hex, the build writes them, so they need no escaping in a selector.
  const block = doc.querySelector(`script[${DEMO_ATTR.shared}="${hash}"]`);
  if (!block) {
    throw new DemoSpecError(`The page has no shared value block ${hash} for this demo's spec.`);
  }
  return JSON.parse(block.textContent ?? "");
}

/**
 * The demo's host options from its spec script's `data-demo-mount` attribute;
 * an empty object when it sets none.
 *
 * @throws {SyntaxError} When the attribute is not valid JSON.
 */
export function readMountOptions(figure: Element): DemoMountOptions {
  const script = figure.querySelector(`script[${DEMO_ATTR.spec}]`);
  return JSON.parse(script?.getAttribute(DEMO_ATTR.mountOptions) ?? "{}") as DemoMountOptions;
}

function figureSpecScript(figure: Element): Element {
  const script = figure.querySelector(`script[${DEMO_ATTR.spec}]`);
  if (!script) throw new DemoSpecError("The figure has no embedded spec.");
  return script;
}

function sharedRefs(script: Element): DemoSharedRef[] {
  return JSON.parse(script.getAttribute(DEMO_ATTR.sharedRefs) ?? "[]") as DemoSharedRef[];
}

/**
 * Loads the shared files a figure's embedded spec needs, when any are pending.
 *
 * @throws {DemoSpecError} When the figure has no spec or a shared file cannot load.
 * @throws {SyntaxError} When the spec's references are not valid JSON.
 */
export function loadFigureValues(figure: Element): Promise<void> | undefined {
  return loadSharedValues(sharedRefs(figureSpecScript(figure)), figure.ownerDocument);
}

/**
 * Reads a fresh copy of the figure's complete spec after any shared files load.
 *
 * @throws {DemoSpecError} When the figure has no spec or a shared value is unavailable.
 * @throws {SyntaxError} When the spec or a shared block is not valid JSON.
 * @throws {SpecPathError} When a shared reference has an invalid path.
 */
export function readFigureSpec(figure: Element): VizSpec {
  const script = figureSpecScript(figure);
  const spec: unknown = JSON.parse(script.textContent ?? "");
  fillSharedValues(spec, sharedRefs(script), figure.ownerDocument);
  return spec as VizSpec;
}

function readSharedFile(doc: Document, url: string): unknown {
  const file = filesByPage.get(doc)?.get(url);
  if (!file || file instanceof Promise) {
    throw new DemoSpecError(`Demo data from ${url} has not loaded.`);
  }
  return structuredClone(file);
}

/**
 * Fills each shared reference in a parsed spec in place.
 *
 * @throws {DemoSpecError} When a referenced block or file is unavailable.
 * @throws {SyntaxError} When a shared block is not valid JSON.
 * @throws {SpecPathError} When a shared reference has an invalid path.
 */
export function fillSharedValues(
  spec: unknown,
  refs: readonly DemoSharedRef[],
  doc: Document,
): void {
  for (const { path, hash, url } of refs) {
    setValueAt(spec, path, url === undefined ? sharedValue(doc, hash) : readSharedFile(doc, url));
  }
}
