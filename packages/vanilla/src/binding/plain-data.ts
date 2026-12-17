/**
 * Structural equality and snapshots for the plain data adapters pass to a mount: specs,
 * themes and option records. Framework renders recreate these objects with the same
 * content, and some frameworks mutate them in place, so the binding compares content
 * against a private copy instead of trusting identity.
 */

type PlainRecord = Record<string, unknown>;

function isPlainRecord(value: unknown): value is PlainRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Keys with a defined value, so `{ a: undefined }` matches `{}` as it does in JSON. */
function definedKeys(record: PlainRecord): string[] {
  return Object.keys(record).filter((key) => record[key] !== undefined);
}

/** Compare positions along the current paths. Shared siblings are independent rows. */
function same(a: unknown, b: unknown, left: object[], right: object[]): boolean {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b);
  const i = left.indexOf(a);
  const j = right.indexOf(b);
  if (i >= 0 || j >= 0) return i === j;
  if (a === b) return true;
  if (a instanceof Date && b instanceof Date) return Object.is(a.getTime(), b.getTime());
  left.push(a);
  right.push(b);
  const equal = sameChildren(a, b, left, right);
  left.pop();
  right.pop();
  return equal;
}

function sameChildren(a: object, b: object, left: object[], right: object[]): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    // Array.every skips holes, so compare the value at every index.
    for (let i = 0; i < a.length; i++) {
      if (!same(a[i], b[i], left, right)) return false;
    }
    return true;
  }
  if (!isPlainRecord(a) || !isPlainRecord(b)) return false;
  const keys = definedKeys(a);
  return (
    keys.length === definedKeys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key], left, right))
  );
}

/**
 * True when two values hold the same plain data. Arrays and plain objects compare by
 * content, dates by time, and everything else (functions, class instances, maps) by
 * identity. Keys whose value is undefined count as absent.
 */
export function samePlainData(a: unknown, b: unknown): boolean {
  return same(a, b, [], []);
}

/**
 * Copies the plain parts of a value so later in-place edits to the caller's object are
 * still detected as changes. Non-plain values are kept by reference, as `samePlainData`
 * compares them by identity anyway.
 */
export function snapshotPlainData<T>(value: T, copies = new WeakMap<object, unknown>()): T {
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (!Array.isArray(value) && !isPlainRecord(value)) return value;
  const existing = copies.get(value);
  if (existing) return existing as T;
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    copies.set(value, copy);
    for (const item of value) copy.push(snapshotPlainData(item, copies));
    return copy as T;
  }
  const copy: PlainRecord = {};
  copies.set(value, copy);
  for (const key of Object.keys(value)) {
    const entry = snapshotPlainData(value[key], copies);
    if (key === '__proto__')
      Object.defineProperty(copy, key, {
        value: entry,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    else copy[key] = entry;
  }
  return copy as T;
}
