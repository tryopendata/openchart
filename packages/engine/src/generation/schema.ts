/**
 * Builds the compact schema from a checked request.
 *
 * It holds to what both providers accept (see providers.ts): closed objects, every property
 * required, no recursion and no numeric or length limits. Filters are therefore a flat list in
 * which each condition names its parent group.
 */
import type { GenerationRequest, GenerationSchema } from './types';
import { GUIDES, MARKS, MEASURES, ROOT, STACKS } from './vocabulary';

const word = (...values: readonly string[]): GenerationSchema => ({
  type: 'string',
  enum: [...values],
});
const ref = (name: string): GenerationSchema => ({ $ref: `#/$defs/${name}` });
const closed = (properties: Record<string, GenerationSchema>): GenerationSchema => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const text = (description: string): GenerationSchema => ({ type: 'string', description });

/** Field names grouped by where they can go. A group with no fields has no branch in the schema. */
function fieldGroups({ fields }: GenerationRequest): Record<string, string[]> {
  const names = (...types: string[]) =>
    fields.filter(({ type }) => types.includes(type)).map(({ name }) => name);
  return {
    number: names('quantitative'),
    category: names('temporal', 'nominal', 'ordinal'),
    series: names('nominal', 'ordinal'),
    any: fields.map(({ name }) => name),
  };
}

/** What an x or y position can hold. Only bars take `stack`. */
function position(groups: Record<string, string[]>, stacked: boolean): GenerationSchema {
  const axis = ref('guide');
  const measure = { axis, ...(stacked && { stack: ref('stack') }) };
  const branches: GenerationSchema[] = [];
  if (groups.category.length > 0)
    branches.push(closed({ role: word('category'), field: ref('category'), axis }));
  if (groups.number.length > 0)
    branches.push(
      closed({
        role: word('value'),
        field: ref('number'),
        aggregate: word('none', ...MEASURES),
        ...measure,
      }),
    );
  branches.push(
    closed({ role: word('count'), ...measure }),
    closed({ role: word('distinct'), field: ref('any'), ...measure }),
  );
  return { anyOf: branches };
}

function color(groups: Record<string, string[]>): GenerationSchema {
  const none = closed({ split: word('none') });
  if (groups.series.length === 0) return none;
  const split = { split: word('series'), field: ref('series'), legend: ref('guide') };
  return { anyOf: [none, closed(split)] };
}

function condition(groups: Record<string, string[]>): GenerationSchema {
  const parent = ref('parent');
  const branches = [closed({ op: word('and', 'or', 'not'), id: { type: 'string' }, parent })];
  if (groups.number.length > 0) {
    const field = ref('number');
    const number: GenerationSchema = { type: 'number' };
    branches.push(
      closed({ op: word('equalNumber', 'lt', 'lte', 'gt', 'gte'), field, value: number, parent }),
      closed({ op: word('range'), field, min: number, max: number, parent }),
      closed({ op: word('oneOfNumbers'), field, values: { type: 'array', items: number }, parent }),
    );
  }
  if (groups.category.length > 0) {
    const field = ref('category');
    const value: GenerationSchema = { type: ['string', 'boolean'] };
    branches.push(
      closed({ op: word('equal'), field, value, parent }),
      closed({ op: word('oneOf'), field, values: { type: 'array', items: value }, parent }),
    );
  }
  branches.push(
    closed({ op: word('valid'), field: ref('any'), valid: { type: 'boolean' }, parent }),
  );
  return { anyOf: branches };
}

/**
 * Build the schema for a request that passed `checkRequest`. It holds field names, field types
 * and fixed words only, so it is the same whatever the rows contain.
 */
export function buildSchema(request: GenerationRequest): GenerationSchema {
  const groups = fieldGroups(request);
  const marks = MARKS.filter((mark) => request.marks.includes(mark));
  const chart = (mark: string) =>
    closed({
      mark: word(mark),
      title: text('Headline. An empty string means no title.'),
      x: ref(`${mark}Position`),
      y: ref(`${mark}Position`),
      color: ref('color'),
      filter: {
        type: 'array',
        description: 'Conditions on the rows, all of which must hold. Empty keeps every row.',
        items: ref('condition'),
      },
    });
  const unsupported = closed({
    mark: word('unsupported'),
    reason: text('What the request needs that this schema cannot express.'),
  });
  const lists = Object.entries(groups).filter(([, names]) => names.length > 0);
  return {
    ...closed({
      chart: {
        description: 'Use unsupported instead of leaving out part of the request.',
        anyOf: [...marks.map(chart), unsupported],
      },
    }),
    $defs: {
      ...Object.fromEntries(lists.map(([name, names]) => [name, word(...names)])),
      guide: word(...GUIDES),
      ...(marks.includes('bar') && {
        stack: {
          ...word(...STACKS),
          description:
            'unset stacks color series from zero. null and group put them side by side. overlay shares one baseline.',
        },
      }),
      parent: text(`"${ROOT}", or the id of an and, or, not group listed earlier.`),
      color: color(groups),
      condition: condition(groups),
      ...Object.fromEntries(
        marks.map((mark) => [`${mark}Position`, position(groups, mark === 'bar')]),
      ),
    },
  };
}
