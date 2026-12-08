/**
 * Checks the editor text the way the library judges a spec: JSON syntax with
 * offsets, then spec sugar and validateSpec, then race data rules. Pure.
 */
import type { CheckResult } from "./types";

/** Checks the text and returns every problem and warning; never throws for bad input. */
export function checkSpec(_text: string): CheckResult {
  throw new Error("not implemented");
}
