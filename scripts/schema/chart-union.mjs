/**
 * Restructures the generated ChartSpec union into shared definitions.
 *
 * ts-json-schema-generator inlines the generic BaseChartSpec into all 19
 * ChartSpec members, so every member repeats the same chart properties and
 * differs only in `mark` and `encoding`. This step emits:
 *
 *   - `ChartSpecBase`: the shared, closed property block.
 *   - `ChartSpec`: one `allOf` member per mark that narrows `mark` (inline,
 *     where the mark-options tests read it) and `encoding`, and requires
 *     `data`, `encoding`, `mark` and the mark's required channels.
 *
 * Each named encoding retains its standalone requirements. Only a layer
 * leaf can inherit channels, so its partial form is defined separately.
 */

import { definitionRef } from './definitions.mjs';

const MEMBER_KEYS = ['mark', 'encoding'];

/** Returns the mark name from a member's `mark: 'bar' | { type: 'bar', ... }` schema. */
function markNameOf(member) {
  const shorthand = member.properties.mark?.anyOf?.find((branch) => branch.const !== undefined);
  if (typeof shorthand?.const !== 'string') {
    throw new Error('ChartSpec member has no string mark shorthand to name it by.');
  }
  return shorthand.const;
}

/** The member's properties other than mark and encoding, as a stable string. */
function sharedPropertiesKey(member) {
  const shared = Object.entries(member.properties).filter(([key]) => !MEMBER_KEYS.includes(key));
  return JSON.stringify(shared);
}

/**
 * Confirms every member is a closed object carrying mark, encoding and an
 * identical shared block, so hoisting cannot change what the union accepts.
 *
 * @throws {Error} When a member diverges; the generator output changed shape.
 */
function assertUniformMembers(members) {
  const expected = sharedPropertiesKey(members[0]);
  for (const member of members) {
    const closed = member.type === 'object' && member.additionalProperties === false;
    const hasPair = MEMBER_KEYS.every((key) => member.properties?.[key] !== undefined);
    if (!closed || !hasPair || sharedPropertiesKey(member) !== expected) {
      throw new Error(
        `ChartSpec member "${markNameOf(member)}" no longer shares the chart base; update scripts/schema/chart-union.mjs.`,
      );
    }
  }
}

/** Builds the closed shared block. mark and encoding are declared so `additionalProperties` sees them. */
function chartSpecBase(first) {
  const { mark: _mark, encoding: _encoding, ...shared } = first.properties;
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      mark: { description: 'Mark type (string shorthand or MarkDef object).' },
      encoding: { description: 'Encoding channel map.' },
      ...shared,
    },
  };
}

/**
 * Hoists the shared chart block and per-mark schemas into definitions.
 * Returns each mark's name, mark schema and encoding reference so layer
 * leaves can reuse them.
 * No-op (returns []) for schemas without a ChartSpec union, such as tables.
 *
 * @throws {Error} When the ChartSpec union no longer has the expected shape.
 */
export function hoistChartUnion(schema) {
  const defs = schema.definitions;
  const chart = defs?.ChartSpec;
  if (!chart) return [];
  const members = chart.anyOf;
  if (!Array.isArray(members) || members.length === 0) {
    throw new Error('ChartSpec is not a union of mark members.');
  }
  assertUniformMembers(members);
  defs.ChartSpecBase = chartSpecBase(members[0]);

  const marks = members.map((member) => {
    const mark = markNameOf(member);
    const markSchema = member.properties.mark;
    const encodingRef = member.properties.encoding.$ref;
    return { mark, markSchema, encodingRef, member };
  });

  chart.anyOf = marks.map(({ markSchema, encodingRef, member }) => ({
    allOf: [
      { $ref: definitionRef('ChartSpecBase') },
      {
        type: 'object',
        required: member.required,
        properties: {
          mark: markSchema,
          encoding: { $ref: encodingRef },
        },
      },
    ],
  }));
  return marks.map(({ mark, markSchema, encodingRef }) => ({ mark, markSchema, encodingRef }));
}
