/**
 * Maps a JSON Pointer from a validation error to a range in the authored text,
 * following the spec sugar rewrites and falling back to the deepest ancestor. Pure.
 *
 * The engine validates the sugar-expanded spec, so its pointers name the
 * canonical spelling (`/data/0`, `/chrome/title`) while the reader may have
 * written the sugar (`data.values`, a top-level `title`). Each pointer is tried
 * as written and in its sugar spellings, and the deepest match wins.
 */
import { findNodeAtLocation, type Node, parseTree } from "jsonc-parser";
import type { SourceRange } from "./types";

type Segments = readonly string[];

/** How far a pointer resolved into the tree: the node reached and how many segments it took. */
type Resolution = { node: Node; depth: number; complete: boolean };

const ARRAY_INDEX = /^(0|[1-9]\d*)$/;

/** The range of the value at `pointer` in `text`, or of its deepest existing ancestor. */
export function locatePointer(text: string, pointer: string): SourceRange | undefined {
  const root = parseTree(text);
  if (!root) return undefined;
  const segments = decodePointer(pointer);
  const resolutions = spellingsOf(segments).map((spelling) => resolve(root, spelling));
  const best = resolutions.find((resolution) => resolution.complete) ?? deepest(resolutions);
  return { offset: best.node.offset, length: best.node.length };
}

/** Splits an RFC 6901 pointer into its unescaped reference tokens. */
function decodePointer(pointer: string): Segments {
  if (pointer === "") return [];
  // ~1 is decoded before ~0 so that "~01" stays the literal key "~1".
  return pointer
    .slice(1)
    .split("/")
    .map((token) => token.replaceAll("~1", "/").replaceAll("~0", "~"));
}

/** The pointer as written, then each spelling the reader may have used before sugar expansion. */
function spellingsOf(segments: Segments): Segments[] {
  const [first, second, ...rest] = segments;
  const spellings: Segments[] = [segments];
  if (first === "data" && second !== undefined && ARRAY_INDEX.test(second)) {
    spellings.push(["data", "values", second, ...rest]);
  }
  if (first === "chrome" && (second === "title" || second === "subtitle")) {
    spellings.push([second, ...rest]);
  }
  if (first === "encoding" && second === "y") spellings.push(["encoding", "theta", ...rest]);
  if (first === "encoding" && second === "theta") spellings.push(["encoding", "y", ...rest]);
  return spellings;
}

/** Walks the tree one segment at a time, stopping at the last node that exists. */
function resolve(root: Node, segments: Segments): Resolution {
  let node = root;
  for (const [depth, segment] of segments.entries()) {
    const child = childOf(node, segment);
    if (!child) return { node, depth, complete: false };
    node = child;
  }
  return { node, depth: segments.length, complete: true };
}

/** The value node under `node` named by one pointer segment, if any. */
function childOf(node: Node, segment: string): Node | undefined {
  if (node.type === "array") {
    return ARRAY_INDEX.test(segment) ? findNodeAtLocation(node, [Number(segment)]) : undefined;
  }
  if (node.type === "object") return findNodeAtLocation(node, [segment]);
  return undefined;
}

/** The resolution that got furthest; the earliest spelling wins a tie. */
function deepest(resolutions: readonly Resolution[]): Resolution {
  return resolutions.reduce((best, next) => (next.depth > best.depth ? next : best));
}
