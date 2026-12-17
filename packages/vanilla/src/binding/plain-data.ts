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

function sameRecords(a: PlainRecord, b: PlainRecord, seen: WeakMap<object, object>): boolean {
  const keys = definedKeys(a);
  if (keys.length !== definedKeys(b).length) return false;
  return keys.every((key) => Object.hasOwn(b, key) && same(a[key], b[key], seen));
}

function same(a: unknown, b: unknown, seen: WeakMap<object, object>): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date && b instanceof Date) return Object.is(a.getTime(), b.getTime());
  const arrays = Array.isArray(a) && Array.isArray(b);
  if (!arrays && !(isPlainRecord(a) && isPlainRecord(b))) return false;
  const left = a as object;
  // A cycle already being compared against the same partner adds nothing new.
  if (seen.get(left) === b) return true;
  seen.set(left, b as object);
  if (!arrays) return sameRecords(a as PlainRecord, b as PlainRecord, seen);
  const [x, y] = [a as unknown[], b as unknown[]];
  return x.length === y.length && x.every((item, i) => same(item, y[i], seen));
}

/**
 * True when two values hold the same plain data. Arrays and plain objects compare by
 * content, dates by time, and everything else (functions, class instances, maps) by
 * identity. Keys whose value is undefined count as absent.
 */
export function samePlainData(a: unknown, b: unknown): boolean {
  return same(a, b, new WeakMap());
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
