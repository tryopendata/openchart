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
 * Required channels move off the `<Mark>Encoding<DataRow>` definitions onto
 * the ChartSpec member, so a layer leaf can reuse the same mark-specific
 * encoding without requiring channels an ancestor layer supplies.
 */

import { definitionName, definitionRef } from './definitions.mjs';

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
 * Removes and returns the required channels of the encoding definition a member references.
 *
 * @throws {Error} When the definition is missing or another mark already took it,
 *   since moving its required channels would then drop them from that mark.
 */
function takeRequiredChannels(defs, encodingRef, taken) {
  const name = definitionName(encodingRef);
  const encoding = defs[name];
  if (!encoding) throw new Error(`ChartSpec encoding definition "${name}" is missing.`);
  if (taken.has(name)) throw new Error(`Two ChartSpec marks share the encoding "${name}".`);
  taken.add(name);
  const required = encoding.required ?? [];
  delete encoding.required;
  return required;
}

/** Encoding schema for a standalone chart: the mark's channels plus its required ones. */
function standaloneEncoding(encodingRef, requiredChannels) {
  if (requiredChannels.length === 0) return { $ref: encodingRef };
  return { allOf: [{ $ref: encodingRef }, { required: requiredChannels }] };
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

  const takenEncodings = new Set();
  const marks = members.map((member) => {
    const mark = markNameOf(member);
    const markSchema = member.properties.mark;
    const encodingRef = member.properties.encoding.$ref;
    const requiredChannels = takeRequiredChannels(defs, encodingRef, takenEncodings);
    return { mark, markSchema, encodingRef, requiredChannels, member };
  });

  chart.anyOf = marks.map(({ markSchema, encodingRef, requiredChannels, member }) => ({
    allOf: [
      { $ref: definitionRef('ChartSpecBase') },
      {
        type: 'object',
        required: member.required,
        properties: {
          mark: markSchema,
          encoding: standaloneEncoding(encodingRef, requiredChannels),
        },
      },
    ],
  }));
  return marks.map(({ mark, markSchema, encodingRef }) => ({ mark, markSchema, encodingRef }));
}
