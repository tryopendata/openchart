/**
 * Cuts a chart spec into the blocks the docs home prints beside the chart it
 * draws: consecutive runs of the spec's top-level keys, each linked to the docs
 * page that covers it. Printed one after another the blocks are the whole spec
 * as JSON, set compactly (a value stays on one line while it fits the panel),
 * with the data rows after the first counted in a comment. Every top-level key
 * must belong to a block, so the panel never drops part of the spec it shows.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";

/** One block of the spec: the top-level keys it prints and the page that documents them. */
export type SpecBlockGroup = {
  readonly keys: readonly string[];
  /** The link text: the docs page's name. */
  readonly label: string;
  readonly href: string;
};

/** A group with its lines of JSON, ready to print after the block before it. */
export type SpecBlock = SpecBlockGroup & { readonly code: string };

/** Thrown when the groups and the spec's top-level keys do not match one to one. */
export class SpecBlockError extends Error {}

/** The widest line, in characters, the panel shows without wrapping at desktop width. */
export const SPEC_LINE_WIDTH = 60;

/** Data rows written out before the rest are counted. */
const ROWS_SHOWN = 1;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A value as JSON on one line, spaced the way a person writes it. */
function oneLine(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(oneLine).join(", ")}]`;
  if (isObject(value)) {
    const entries = Object.entries(value).map(
      ([key, item]) => `${JSON.stringify(key)}: ${oneLine(item)}`,
    );
    return entries.length === 0 ? "{}" : `{ ${entries.join(", ")} }`;
  }
  return JSON.stringify(value);
}

/**
 * A value as JSON that stays on one line while the line fits, and otherwise
 * breaks into one line per element. `used` is what the line already holds
 * before the value: its indent and key.
 */
function compact(value: unknown, indent: string, used: number): string {
  const flat = oneLine(value);
  // One more character for the comma that follows.
  if (used + flat.length + 1 <= SPEC_LINE_WIDTH) return flat;
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    const items = value.map((item) => inner + compact(item, inner, inner.length));
    return `[\n${items.join(",\n")}\n${indent}]`;
  }
  if (isObject(value)) {
    const entries = Object.entries(value).map(([key, item]) => {
      const prefix = `${inner}${JSON.stringify(key)}: `;
      return prefix + compact(item, inner, prefix.length);
    });
    return `{\n${entries.join(",\n")}\n${indent}}`;
  }
  return flat;
}

/** The data rows: the first written out, the rest counted in a comment. */
function rows(data: readonly unknown[], indent: string): string {
  const inner = `${indent}  `;
  const shown = data.slice(0, ROWS_SHOWN).map((row) => `${inner}${oneLine(row)},`);
  const rest = data.length - ROWS_SHOWN;
  return `[\n${shown.join("\n")}\n${inner}// … ${rest} more ${rest === 1 ? "row" : "rows"}\n${indent}]`;
}

function property(key: string, value: unknown): string {
  const indent = "  ";
  const prefix = `${indent}${JSON.stringify(key)}: `;
  if (key === "data" && Array.isArray(value) && value.length > ROWS_SHOWN) {
    return prefix + rows(value, indent);
  }
  return prefix + compact(value, indent, prefix.length);
}

function assertCovers(spec: Record<string, unknown>, groups: readonly SpecBlockGroup[]): void {
  const grouped = groups.flatMap((group) => group.keys);
  const missing = grouped.filter((key) => !(key in spec));
  const loose = Object.keys(spec).filter((key) => !grouped.includes(key));
  const twice = grouped.filter((key, index) => grouped.indexOf(key) !== index);
  if (missing.length + loose.length + twice.length === 0) return;
  const problems = [
    missing.length ? `not in the spec: ${missing.join(", ")}` : "",
    loose.length ? `in no block: ${loose.join(", ")}` : "",
    twice.length ? `in two blocks: ${twice.join(", ")}` : "",
  ].filter(Boolean);
  throw new SpecBlockError(
    `The spec's top-level keys and the blocks' keys differ (${problems.join("; ")}). List every key in exactly one block.`,
  );
}

/**
 * The spec as blocks of JSON lines, in the groups' order. Joined with newlines
 * the blocks' code is the whole spec, braces included.
 *
 * @throws {SpecBlockError} When a top-level key is in no group or in two, or a group names a key the spec lacks.
 */
export function specBlocks(spec: VizSpec, groups: readonly SpecBlockGroup[]): SpecBlock[] {
  const fields = spec as unknown as Record<string, unknown>;
  assertCovers(fields, groups);
  const last = groups.flatMap((group) => group.keys).at(-1);
  return groups.map((group, index) => {
    const lines = group.keys.map((key) => property(key, fields[key]) + (key === last ? "" : ","));
    const open = index === 0 ? ["{"] : [];
    const close = index === groups.length - 1 ? ["}"] : [];
    return { ...group, code: [...open, ...lines, ...close].join("\n") };
  });
}
