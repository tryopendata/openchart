/**
 * Small structural checks for untrusted theme input. Each check returns the
 * accepted copy of a value or `REJECT`, and reports why at the value's own
 * JSON Pointer. Objects keep their valid siblings; pairs and arrays are
 * accepted or rejected whole. Inputs are read, never written.
 */

import { jsonPointer } from '../../helpers/json-pointer';
import { isPrototypeKey } from './values';

/** One rejected leaf: where it is, what is wrong and what to write instead. */
export interface ThemeIssue {
  /** A shape mismatch can also be reported by the authored grammar. */
  code?: 'INVALID_TYPE';
  path: string;
  message: string;
  suggestion: string;
}

/** Marks a value the caller must leave out of its result. */
export const REJECT: unique symbol = /* @__PURE__ */ Symbol('reject');

type Segment = string | number;

/** Where a check is running and where it reports. */
export interface CheckContext {
  readonly prefix: string;
  readonly issues: ThemeIssue[];
  /** Objects on the current path, to refuse circular input. */
  readonly ancestors: Set<object>;
}

/** Validates one value and returns its accepted copy or `REJECT`. */
export type Check = (value: unknown, at: readonly Segment[], context: CheckContext) => unknown;

/** Record an issue at `at` below the context prefix. */
export function report(
  context: CheckContext,
  at: readonly Segment[],
  message: string,
  suggestion: string,
  code?: ThemeIssue['code'],
): typeof REJECT {
  context.issues.push({
    path: `${context.prefix}${jsonPointer(...at)}`,
    message,
    suggestion,
    ...(code && { code }),
  });
  return REJECT;
}

/** Keep the predicate's specific guidance while distinguishing a wrong type from a bad value. */
export function leaf(
  problem: (value: unknown) => string | undefined,
  suggestion: string,
  expected: 'number' | 'string' = 'string',
): Check {
  return (value, at, context) => {
    const reason = problem(value);
    if (reason === undefined) return value;
    const code = typeof value === expected ? undefined : 'INVALID_TYPE';
    return report(context, at, `${label(at)} ${reason}.`, suggestion, code);
  };
}

/** Accept `null` as an explicit clear, otherwise apply `check`. */
export function nullable(check: Check): Check {
  return (value, at, context) => (value === null ? null : check(value, at, context));
}

/** True for a non-array object. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Check a record whose keys are listed in `fields`. Unknown and prototype keys
 * are dropped with an issue, undefined values are ignored, and every valid
 * sibling is kept. With `required`, missing or rejected required fields reject
 * the whole object, since it has no meaning without them.
 */
export function record(
  fields: Readonly<Record<string, Check>>,
  required: readonly string[] = [],
): Check {
  const unknownHint = `Use one of: ${Object.keys(fields).join(', ')}.`;
  return (value, at, context) =>
    checkEntries(value, at, context, {
      fieldFor: (key) => (Object.hasOwn(fields, key) ? fields[key] : undefined),
      required,
      unknownHint,
    });
}

/** Check a record with caller-chosen keys (palette names), each value checked by `entry`. */
export function recordOf(entry: Check): Check {
  const options = { fieldFor: () => entry, required: [], unknownHint: 'Rename the entry.' };
  return (value, at, context) => checkEntries(value, at, context, options);
}

interface EntryOptions {
  fieldFor: (key: string) => Check | undefined;
  required: readonly string[];
  unknownHint: string;
}

function checkEntries(
  value: unknown,
  at: readonly Segment[],
  context: CheckContext,
  { fieldFor, required, unknownHint }: EntryOptions,
): unknown {
  if (typeof value === 'object' && value !== null && context.ancestors.has(value))
    return report(context, at, `${label(at)} refers to itself.`, 'Remove the circular reference.');
  if (!isRecord(value))
    return report(context, at, `${label(at)} must be an object.`, 'Use an object.');
  const entries = ownEntries(value);
  if (!entries)
    return report(context, at, `${label(at)} could not be read.`, 'Pass plain JSON data.');
  context.ancestors.add(value);
  const accepted: Record<string, unknown> = {};
  let rejected = 0;
  let requiredRejected = false;
  for (const [key, field] of entries) {
    if (field === undefined) continue;
    if (field === UNREADABLE) {
      report(
        context,
        [...at, key],
        `${label([...at, key])} could not be read.`,
        'Pass plain JSON data.',
      );
      rejected++;
      continue;
    }
    const check = isPrototypeKey(key) ? undefined : fieldFor(key);
    const checked = check
      ? check(field, [...at, key], context)
      : report(context, [...at, key], `${label([...at, key])} is not a theme key.`, unknownHint);
    if (checked !== REJECT) accepted[key] = checked;
    else {
      rejected++;
      requiredRejected ||= required.includes(key);
    }
  }
  context.ancestors.delete(value);
  // A rejected required field already has its own issue; the object goes with it.
  if (requiredRejected) return REJECT;
  const missing = required.filter((key) => !(key in accepted));
  if (missing.length)
    return report(
      context,
      at,
      `${label(at)} needs ${missing.join(' and ')}.`,
      `Add ${missing.join(' and ')}.`,
    );
  // Nothing usable is left; omit the empty container so it cannot shadow a lower source.
  if (rejected > 0 && Object.keys(accepted).length === 0) return REJECT;
  return accepted;
}

/** Stands in for a property whose getter throws. */
const UNREADABLE: unique symbol = /* @__PURE__ */ Symbol('unreadable');

/**
 * Own enumerable entries, or undefined when the keys cannot be listed (a
 * hostile proxy). A property whose getter throws reads as `UNREADABLE`.
 */
function ownEntries(value: Record<string, unknown>): [string, unknown][] | undefined {
  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    return undefined;
  }
  return keys.map((key) => {
    try {
      return [key, value[key]];
    } catch {
      return [key, UNREADABLE];
    }
  });
}

/**
 * Check an array whose items all pass `item`. The array is atomic: one bad
 * item, a hole, or fewer than `minLength` items rejects it whole, because a
 * partial palette would shift every later slot.
 */
export function list(item: Check, minLength = 1): Check {
  return (value, at, context) => {
    if (!Array.isArray(value))
      return report(context, at, `${label(at)} must be an array.`, 'Use an array of colors.');
    if (value.length < minLength)
      return report(
        context,
        at,
        `${label(at)} needs at least ${minLength} item.`,
        'Add a color, or omit the array.',
      );
    if (context.ancestors.has(value))
      return report(
        context,
        at,
        `${label(at)} refers to itself.`,
        'Remove the circular reference.',
      );
    context.ancestors.add(value);
    const before = context.issues.length;
    const accepted: unknown[] = [];
    for (let index = 0; index < value.length; index++) {
      if (!(index in value)) {
        report(
          context,
          [...at, index],
          `${label([...at, index])} is missing.`,
          'Fill every slot; the array is ignored until then.',
        );
        continue;
      }
      accepted.push(item(value[index], [...at, index], context));
    }
    context.ancestors.delete(value);
    return context.issues.length > before ? REJECT : accepted;
  };
}

/** Dotted label for messages, e.g. `fonts.sizes.title` or `colors.categorical[2]`. */
function label(at: readonly Segment[]): string {
  if (at.length === 0) return 'The theme';
  return at
    .map((segment, index) =>
      typeof segment === 'number' ? `[${segment}]` : index === 0 ? segment : `.${segment}`,
    )
    .join('');
}
