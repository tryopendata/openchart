/**
 * Cheap union branch selection. A probe reads only what identifies a branch: the value's type
 * (an enum counts as its members' type), `const` discriminators, and required keys (following required properties a few levels down,
 * which reaches `mark.type` and `type: 'text'`). A probe never accepts more than the full rule
 * would reject: a contradicted branch can't match, and an incomplete one is missing a required key.
 */
import { declaredRule, hasField, isRecord, type RuleRef, resolveRule, typeBit } from './rule';

/** Nothing the probe reads rules this branch out. */
export const FITS = 0;
/** The branch's identifying fields fit, but a required key is missing. */
export const INCOMPLETE = 1;
/** A type or discriminator literal rules the branch out. */
export const CONTRADICTS = 2;

// Discriminators sit near a branch's root. The cap also stops a cyclic value from recursing.
const PROBE_DEPTH = 4;

function sameJsonType(member: unknown, value: unknown): boolean {
  return typeof member === typeof value && (member === null) === (value === null);
}

function bestOf(branches: readonly RuleRef[], value: unknown, depth: number): number {
  let best = CONTRADICTS;
  for (const branch of branches) best = Math.min(best, probe(branch, value, depth));
  return best;
}

/** Ranks how well a value fits a union branch: FITS, INCOMPLETE or CONTRADICTS. */
export function probe(ref: RuleRef, value: unknown, depth = 0): number {
  const rule = resolveRule(ref);
  if (rule.t !== undefined && !(rule.t & typeBit(value))) return CONTRADICTS;
  if (rule.c !== undefined && value !== rule.c) return CONTRADICTS;
  // An enum discriminates by type only. Its members are ordinary configuration choices, and a
  // misspelled one should still identify the alternative it belongs to.
  if (rule.e && !rule.e.some((member) => sameJsonType(member, value))) return CONTRADICTS;
  let fit = FITS;
  for (const part of rule.all ?? []) fit = Math.max(fit, probe(part, value, depth));
  if (rule.o) fit = Math.max(fit, bestOf(rule.o, value, depth));
  if (rule.one) fit = Math.max(fit, bestOf(rule.one, value, depth));
  if (fit === CONTRADICTS || !rule.r || !isRecord(value)) return fit;
  for (const key of rule.r) {
    const child = declaredRule(rule, key);
    if (!hasField(value, key)) fit = Math.max(fit, INCOMPLETE);
    else if (child && depth < PROBE_DEPTH) fit = Math.max(fit, probe(child, value[key], depth + 1));
  }
  return fit;
}
