/**
 * Compares a freshly built inventory with the committed one and checks each difference
 * against the approved change list. Every difference is one line in a fixed format, and an
 * approval names that exact line, so a reviewer approves precisely what changed.
 *
 * Line formats:
 *   + entry <specifier>                      a new public entry point
 *   - entry <specifier>                      an entry point that is gone
 *   ~ <specifier> <field>: <old> -> <new>    kind, conditions, runtime, requires or schema root
 *   + <specifier> <kind> <label>             a name now exported
 *   - <specifier> <kind> <label>             a name no longer exported
 *   ~ declaration <key> <old> -> <new>       a declaration whose shape changed
 */
import { readFileSync } from 'node:fs';
import { compareText } from './entries.mjs';

const ENTRY_FIELDS = ['kind', 'conditions', 'runtime', 'requires', 'root'];

/**
 * Lists the changes from `baseline` to `current`, limited to the packages `current` covers.
 */
export function diffInventories(baseline, current) {
  const inScope = (specifier) => current.packages.includes(packageOf(specifier));
  const changes = [];
  const baseEntries = Object.keys(baseline.entries).filter(inScope);
  for (const specifier of baseEntries) {
    if (!(specifier in current.entries)) changes.push(`- entry ${specifier}`);
  }
  for (const [specifier, entry] of Object.entries(current.entries)) {
    const before = baseline.entries[specifier];
    if (!before) changes.push(`+ entry ${specifier}`);
    changes.push(
      ...fieldChanges(specifier, before, entry),
      ...nameChanges(specifier, before, entry),
    );
  }
  for (const [key, digest] of Object.entries(current.declarations)) {
    const previous = baseline.declarations[key];
    if (previous && previous !== digest)
      changes.push(`~ declaration ${key} ${previous} -> ${digest}`);
  }
  return changes.sort(compareText);
}

function fieldChanges(specifier, before, after) {
  if (!before) return [];
  return ENTRY_FIELDS.filter(
    (field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]),
  ).map(
    (field) =>
      `~ ${specifier} ${field}: ${JSON.stringify(before[field])} -> ${JSON.stringify(after[field])}`,
  );
}

function nameChanges(specifier, before, after) {
  const previous = namePairs(before?.names ?? {});
  const next = namePairs(after.names);
  return [
    ...[...next].filter((pair) => !previous.has(pair)).map((pair) => `+ ${specifier} ${pair}`),
    ...[...previous].filter((pair) => !next.has(pair)).map((pair) => `- ${specifier} ${pair}`),
  ];
}

function namePairs(names) {
  return new Set(
    Object.entries(names).flatMap(([kind, labels]) => labels.map((label) => `${kind} ${label}`)),
  );
}

/** Names the package a change line belongs to, so partial runs ignore other packages' approvals. */
function changePackage(line) {
  const declaration = /^~ declaration ((?:npm:)?[^:]+):/.exec(line);
  if (declaration) return declaration[1];
  const specifier = /@opendata-ai\/openchart-[a-z]+/.exec(line);
  return specifier ? packageOf(specifier[0]) : null;
}

function packageOf(specifier) {
  return /^@opendata-ai\/openchart-([a-z]+)/.exec(specifier)?.[1] ?? null;
}

/**
 * Reads the approved change list: `{ "changes": [{ "change": <line>, "reason": <why> }] }`.
 *
 * @throws {Error} When the file is malformed, an approval lacks a reason, or a line repeats.
 */
export function readApprovals(path) {
  let stored;
  try {
    stored = JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    throw new Error(`Cannot read the approved API changes at ${path}`, { cause });
  }
  if (!Array.isArray(stored?.changes)) {
    throw new Error(`${path} must hold { "changes": [{ "change", "reason" }] }`);
  }
  const seen = new Set();
  for (const [index, approval] of stored.changes.entries()) {
    if (typeof approval?.change !== 'string' || !approval.change.trim()) {
      throw new Error(`${path} changes[${index}] needs the exact change line in "change"`);
    }
    if (typeof approval.reason !== 'string' || !approval.reason.trim()) {
      throw new Error(`${path} changes[${index}] (${approval.change}) needs a "reason"`);
    }
    if (seen.has(approval.change)) throw new Error(`${path} approves "${approval.change}" twice`);
    seen.add(approval.change);
  }
  return stored.changes;
}

/**
 * Splits changes into the ones no approval covers and approvals that match no change.
 *
 * @param packages - Packages the run covered; approvals for other packages are not judged.
 */
export function checkApprovals(changes, approvals, packages) {
  const approved = new Set(approvals.map((approval) => approval.change));
  const happened = new Set(changes);
  return {
    unapproved: changes.filter((change) => !approved.has(change)),
    stale: approvals
      .map((approval) => approval.change)
      .filter((change) => !happened.has(change) && packages.includes(changePackage(change))),
  };
}
