/**
 * The visitor that checks an authored value against generated rules. It follows only what a rule
 * declares: open records and unconstrained arrays are never entered, so data rows are read no
 * deeper than their own type. It never writes to the value.
 */
import { encodePointerToken } from '@opendata-ai/openchart-core';
import { closest, explainNoMatch } from './explain';
import {
  ambiguousIssue,
  constraintIssue,
  cycleIssue,
  type Issue,
  literalIssue,
  missingFieldIssue,
  typeIssue,
  unknownFieldIssue,
} from './issues';
import { CONTRADICTS, FITS, probe } from './probe';
import {
  declaredRule,
  hasField,
  isRecord,
  literalTypes,
  type Rule,
  type RuleRef,
  resolveRule,
  TYPE_BITS,
  typeBit,
} from './rule';

/** Where one pass reports, and the containers it is inside of. */
export interface Walk {
  readonly issues: Issue[];
  /**
   * Pointers to undeclared keys on closed objects, or null while the pass is inside a union
   * alternative it could not identify, where no key can be called unknown for sure.
   */
  readonly unknown: string[] | null;
  /** Objects and arrays currently being entered, to stop on a cyclic value. */
  readonly ancestors: Set<object>;
}

function trial(ref: RuleRef, value: unknown, path: string, walk: Walk): Issue[] {
  const silent: Walk = { issues: [], unknown: null, ancestors: walk.ancestors };
  visit(ref, value, path, silent);
  return silent.issues;
}

function checkScalar(rule: Rule, value: unknown, path: string, walk: Walk): void {
  const { lo, hi, re } = rule;
  if (typeof value === 'number' && lo !== undefined && value < lo)
    walk.issues.push(constraintIssue(path, `be at least ${lo}`, value, `Use ${lo} or more.`));
  if (typeof value === 'number' && hi !== undefined && value > hi)
    walk.issues.push(constraintIssue(path, `be at most ${hi}`, value, `Use ${hi} or less.`));
  if (typeof value === 'string' && re && !re.test(value))
    walk.issues.push(
      constraintIssue(path, `match /${re.source}/`, value, `Use text that matches /${re.source}/.`),
    );
}

function checkExcluded(rule: Rule, value: unknown, path: string, walk: Walk): void {
  if (!rule.no || trial(rule.no, value, path, walk).length > 0) return;
  const excluded = resolveRule(rule.no).c;
  const requirement =
    excluded === undefined ? 'not match this form' : `not be ${JSON.stringify(excluded)}`;
  walk.issues.push(constraintIssue(path, requirement, value, 'Choose a different value.'));
}

// Enters a container once per pass; a container that is its own ancestor is reported, not walked.
function enter(container: object, path: string, walk: Walk, body: () => void): void {
  if (walk.ancestors.has(container)) {
    walk.issues.push(cycleIssue(path));
    return;
  }
  walk.ancestors.add(container);
  body();
  walk.ancestors.delete(container);
}

function visitItems(rule: Rule, items: readonly unknown[], path: string, walk: Walk): void {
  if (rule.n !== undefined && items.length < rule.n)
    walk.issues.push(
      constraintIssue(path, `have at least ${rule.n} items`, items, `Add items up to ${rule.n}.`),
    );
  if (rule.m !== undefined && items.length > rule.m)
    walk.issues.push(
      constraintIssue(
        path,
        `have at most ${rule.m} items`,
        items,
        `Remove items down to ${rule.m}.`,
      ),
    );
  const { u: tuple, i: each } = rule;
  if (!tuple && !each) return;
  const count = tuple ? Math.min(tuple.length, items.length) : items.length;
  // Opaque data rows have only an object constraint. Avoid building a pointer
  // and walking a rule for every valid row, especially on union retries.
  const rows =
    each &&
    !tuple &&
    typeof each !== 'function' &&
    each.t === TYPE_BITS.object &&
    Object.keys(each).length === 1;
  enter(items, path, walk, () => {
    for (let index = 0; index < count; index++) {
      if (rows && isRecord(items[index])) continue;
      const item = tuple ? tuple[index] : (each as RuleRef);
      visit(item, items[index], `${path}/${index}`, walk);
    }
  });
}

function visitField(
  rule: Rule,
  record: Record<string, unknown>,
  key: string,
  path: string,
  walk: Walk,
): void {
  const at = `${path}/${encodePointerToken(key)}`;
  const declared = declaredRule(rule, key);
  if (declared) {
    if (record[key] !== undefined) visit(declared, record[key], at, walk);
  } else if (rule.x) {
    walk.issues.push(unknownFieldIssue(at, key, Object.keys(rule.p ?? {})));
    walk.unknown?.push(at);
  } else if (rule.a) {
    visit(rule.a, record[key], at, walk);
  }
}

function visitFields(rule: Rule, record: Record<string, unknown>, path: string, walk: Walk): void {
  for (const key of rule.r ?? [])
    if (!hasField(record, key)) walk.issues.push(missingFieldIssue(path, key));
  for (const [trigger, needs] of Object.entries(rule.d ?? {})) {
    if (!hasField(record, trigger)) continue;
    for (const key of needs)
      if (!hasField(record, key)) walk.issues.push(missingFieldIssue(path, key, trigger));
  }
  if (!rule.p && !rule.x && !rule.a) return;
  enter(record, path, walk, () => {
    for (const key of Object.keys(record)) visitField(rule, record, key, path, walk);
  });
}

// An invalid conditional color with a fallback still belongs to the conditional
// form. A constant form would misreport its condition as a removable extra key.
// Use the supplied keys before looking at the types of nested values.
function byFields(branches: readonly RuleRef[], value: unknown): readonly RuleRef[] {
  if (!isRecord(value) || !branches.some((ref) => resolveRule(ref).x)) return branches;
  const known = Object.keys(value).filter((key) =>
    branches.some((ref) => declaredRule(resolveRule(ref), key)),
  );
  const matching = branches.filter((ref) => {
    const rule = resolveRule(ref);
    return (
      (!rule.r || rule.r.every((key) => hasField(value, key))) &&
      (!rule.x || known.every((key) => declaredRule(rule, key)))
    );
  });
  return matching.some((ref) => resolveRule(ref).x) ? matching : branches;
}

// A required discriminator can be inside allOf or anyOf. The generator
// rejects recursion through these same-value edges.
function requiresKey(ref: RuleRef, key: string): boolean {
  const rule = resolveRule(ref);
  return Boolean(
    rule.r?.includes(key) ||
      rule.all?.some((part) => requiresKey(part, key)) ||
      (rule.o ?? rule.one)?.every((part) => requiresKey(part, key)),
  );
}

// One identified alternative reports as if it were the only one. Otherwise every viable
// alternative is tried silently, and unknown keys stay unreported because the intended
// alternative is a guess.
function visitUnion(
  options: readonly RuleRef[],
  value: unknown,
  path: string,
  walk: Walk,
  exactlyOne: boolean,
): void {
  const branches = byFields(options, value);
  const fits = branches.map((branch) => probe(branch, value));
  const viable = branches.filter((_, index) => fits[index] !== CONTRADICTS);
  if (viable.length === 0) {
    const trials = branches.map((branch) => trial(branch, value, path, walk));
    walk.issues.push(...explainNoMatch(trials, path, value));
    return;
  }
  if (exactlyOne) {
    const matches = viable.filter((branch) => trial(branch, value, path, walk).length === 0);
    if (matches.length > 1) walk.issues.push(ambiguousIssue(path));
    if (matches.length > 0) return;
  }
  const complete = branches.filter((_, index) => fits[index] === FITS);
  if (complete.length === 1) {
    visit(complete[0], value, path, walk);
    return;
  }
  // A malformed discriminator still identifies its form. For example a
  // layer leaf with mark "lin" needs a spelling hint, not a missing layer.
  // Remain in trial mode so uncertain choices never authorize a removal.
  if (!complete.length && isRecord(value)) {
    const candidates = branches.filter((branch) =>
      Object.keys(value).some(
        (key) =>
          hasField(value, key) &&
          viable.every((other) => {
            const rule = resolveRule(other);
            return rule.x && !declaredRule(rule, key);
          }) &&
          requiresKey(branch, key),
      ),
    );
    if (candidates.length) {
      walk.issues.push(
        ...explainNoMatch(
          candidates.map((ref) => trial(ref, value, path, walk)),
          path,
          value,
        ),
      );
      return;
    }
  }
  const trials = (complete.length > 0 ? complete : viable).map((branch) =>
    trial(branch, value, path, walk),
  );
  if (trials.some((issues) => issues.length === 0)) return;
  walk.issues.push(...closest(trials));
}

// A literal of another JSON type is a type error; only a same-typed miss names the choices.
function literalMiss(path: string, literals: readonly unknown[], value: unknown): Issue {
  const types = literalTypes(literals);
  return types & typeBit(value)
    ? literalIssue(path, literals, value)
    : typeIssue(path, types, value);
}

/** Checks one value against a rule, reporting into the walk. */
export function visit(ref: RuleRef, value: unknown, path: string, walk: Walk): void {
  const rule = resolveRule(ref);
  if (rule.t !== undefined && !(rule.t & typeBit(value))) {
    walk.issues.push(typeIssue(path, rule.t, value));
    return;
  }
  for (const literals of [rule.c === undefined ? undefined : [rule.c], rule.e]) {
    if (!literals || literals.includes(value as string)) continue;
    walk.issues.push(literalMiss(path, literals, value));
    return;
  }
  checkScalar(rule, value, path, walk);
  if (Array.isArray(value)) visitItems(rule, value, path, walk);
  else if (isRecord(value)) visitFields(rule, value, path, walk);
  for (const part of rule.all ?? []) visit(part, value, path, walk);
  if (rule.o) visitUnion(rule.o, value, path, walk, false);
  if (rule.one) visitUnion(rule.one, value, path, walk, true);
  checkExcluded(rule, value, path, walk);
  if (rule.f) {
    const branch = trial(rule.f, value, path, walk).length === 0 ? rule.y : rule.z;
    if (branch) visit(branch, value, path, walk);
  }
}
