/**
 * Maps a JSON Pointer from a validation error to a range in the authored text,
 * following the spec sugar rewrites and falling back to the deepest ancestor. Pure.
 */
import type { SourceRange } from "./types";

/** The range of the value at `pointer` in `text`, or of its deepest existing ancestor. */
export function locatePointer(_text: string, _pointer: string): SourceRange | undefined {
  throw new Error("not implemented");
}
