/**
 * The compact rule shape that scripts/generate-authored-rules.mjs emits from the published
 * JSON schemas, the JSON type bits both sides agree on, and the helpers the generated module
 * builds shared object rules with.
 *
 * Keys are one or two letters because every generated rule repeats them. Each field mirrors one
 * JSON Schema keyword; an absent field means the keyword was absent.
 */

/** A rule, or a thunk for a rule that a recursive reference reaches before it is declared. */
export type RuleRef = Rule | (() => Rule);

/** A rule's declared properties, keyed by property name. */
export type RuleProperties = Readonly<Record<string, RuleRef>>;

/** One schema node. */
export interface Rule {
  /** `type`, as a mask of TYPE_BITS. Dropped when `const` or `enum` already implies it. */
  readonly t?: number;
  /** `const`. Only primitives are generated. */
  readonly c?: string | number | boolean | null;
  /** `enum`. Only primitives are generated. */
  readonly e?: readonly (string | number | boolean | null)[];
  /** `properties`. */
  readonly p?: RuleProperties;
  /** `required`. */
  readonly r?: readonly string[];
  /** `additionalProperties: false`. */
  readonly x?: 1;
  /** `additionalProperties` as a schema: the value rule for undeclared keys. */
  readonly a?: RuleRef;
  /** `items` as one schema for every element. Omitted when it accepts anything. */
  readonly i?: RuleRef;
  /** `items` as a tuple of positional schemas. */
  readonly u?: readonly RuleRef[];
  /** `minItems`. */
  readonly n?: number;
  /** `maxItems`. */
  readonly m?: number;
  /** `minimum`. */
  readonly lo?: number;
  /** `maximum`. */
  readonly hi?: number;
  /** `pattern`, compiled with the `u` flag as Ajv does. */
  readonly re?: RegExp;
  /** `anyOf`. */
  readonly o?: readonly RuleRef[];
  /** `oneOf`. */
  readonly one?: readonly RuleRef[];
  /** `allOf`. */
  readonly all?: readonly RuleRef[];
  /** `not`. */
  readonly no?: RuleRef;
  /** `if`. */
  readonly f?: RuleRef;
  /** `then`. */
  readonly y?: RuleRef;
  /** `else`. */
  readonly z?: RuleRef;
  /** `dependencies` in array form: a present key requires the listed keys. */
  readonly d?: Readonly<Record<string, readonly string[]>>;
}

/**
 * JSON type bits. `number` in a schema is NUMBER | INTEGER. The generator keeps its own copy of
 * these values; the generation tests fail if the two ever disagree.
 */
export const TYPE_BITS = {
  null: 1,
  boolean: 2,
  number: 4,
  integer: 8,
  string: 16,
  array: 32,
  object: 64,
} as const;

/**
 * Joins property records in order. The generated rules use it where several records share a run of
 * properties. Keys are defined rather than assigned, so a `__proto__` key stays an own property.
 */
export function joinProperties(...parts: RuleProperties[]): RuleProperties {
  return Object.fromEntries(parts.flatMap((part) => Object.entries(part)));
}

/**
 * A closed object rule, `type: object` with `additionalProperties: false`: the shape most generated
 * rules have. Without a required list the rule has no `r` key, as an object literal would.
 */
export function closedObject(p: RuleProperties, r?: readonly string[]): Rule {
  return r ? { t: TYPE_BITS.object, p, r, x: 1 } : { t: TYPE_BITS.object, p, x: 1 };
}

/** An object rule with declared properties that also accepts undeclared ones. */
export function openObject(p: RuleProperties, r?: readonly string[]): Rule {
  return r ? { t: TYPE_BITS.object, p, r } : { t: TYPE_BITS.object, p };
}

/** Resolves a thunk left by a recursive reference. */
export function resolveRule(ref: RuleRef): Rule {
  return typeof ref === 'function' ? ref() : ref;
}

/** True for a non-null, non-array object, which is what JSON Schema calls an object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The TYPE_BITS bit for a value. NaN and the infinities get no bit: they can't come from JSON and
 * no rendering path can use them, so they fail every `number` rule.
 */
export function typeBit(value: unknown): number {
  if (value === null) return TYPE_BITS.null;
  switch (typeof value) {
    case 'boolean':
      return TYPE_BITS.boolean;
    case 'string':
      return TYPE_BITS.string;
    case 'number':
      if (Number.isInteger(value)) return TYPE_BITS.integer;
      return Number.isFinite(value) ? TYPE_BITS.number : 0;
    case 'object':
      return Array.isArray(value) ? TYPE_BITS.array : TYPE_BITS.object;
    default:
      return 0;
  }
}

/** True when a record carries a defined own value for the key, the way `required` reads it. */
export function hasField(record: Record<string, unknown>, key: string): boolean {
  return Object.hasOwn(record, key) && record[key] !== undefined;
}

/** The declared rule for a property, ignoring inherited object keys such as `constructor`. */
export function declaredRule(rule: Rule, key: string): RuleRef | undefined {
  return rule.p && Object.hasOwn(rule.p, key) ? rule.p[key] : undefined;
}

/** The TYPE_BITS a set of literals covers; a number literal stands for every number. */
export function literalTypes(literals: readonly unknown[]): number {
  let mask = 0;
  for (const literal of literals) {
    const bit = typeBit(literal);
    mask |=
      bit & (TYPE_BITS.number | TYPE_BITS.integer) ? TYPE_BITS.number | TYPE_BITS.integer : bit;
  }
  return mask;
}
