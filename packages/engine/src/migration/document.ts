/**
 * Copies and edits authored documents for migration. Only own keys of plain objects and arrays
 * are read or written, so an inherited property or a key named `__proto__` is never followed.
 */

type Container = Record<string, unknown> | unknown[];

/** True for arrays and for objects whose prototype is Object.prototype or null. */
export function isPlainContainer(value: unknown): value is Container {
  if (Array.isArray(value)) return true;
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** True for a plain object, as opposed to an array or a class instance. */
export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return isPlainContainer(value) && !Array.isArray(value);
}

function writeOwn(owner: Record<string, unknown>, key: string, value: unknown): void {
  // A plain assignment to `__proto__` would replace the prototype instead of adding a key.
  Object.defineProperty(owner, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

/**
 * Deep-copies plain objects and arrays, keeping each one's prototype and any shared or cyclic
 * references between them. Other objects (dates, class instances) are kept by reference and are
 * never edited by migration.
 */
export function copyDocument<T>(document: T): T {
  const copies = new Map<object, Container>();
  const copy = (value: unknown): unknown => {
    if (!isPlainContainer(value)) return value;
    const existing = copies.get(value);
    if (existing) return existing;
    if (Array.isArray(value)) {
      const items: unknown[] = new Array(value.length);
      copies.set(value, items);
      for (let index = 0; index < value.length; index++)
        if (Object.hasOwn(value, index)) items[index] = copy(value[index]);
      return items;
    }
    const record = Object.create(Object.getPrototypeOf(value)) as Record<string, unknown>;
    copies.set(value, record);
    for (const key of Object.keys(value)) writeOwn(record, key, copy(value[key]));
    return record;
  };
  return copy(document) as T;
}

/** Decodes an RFC 6901 pointer into its reference tokens. The root `''` has none. */
function pointerTokens(pointer: string): string[] | undefined {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) return undefined;
  return pointer
    .slice(1)
    .split('/')
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'));
}

const ARRAY_INDEX = /^(0|[1-9]\d*)$/;

function hasOwnEntry(owner: Container, token: string): boolean {
  if (Array.isArray(owner)) return ARRAY_INDEX.test(token) && Object.hasOwn(owner, token);
  return Object.hasOwn(owner, token);
}

function readOwn(owner: Container, token: string): unknown {
  return Array.isArray(owner) ? owner[Number(token)] : owner[token];
}

// Configuration can share an object with a data row. Copy the edited path
// so a repair at one pointer cannot silently change a second pointer.
export function detachRecord(record: Record<string, unknown>): Record<string, unknown> {
  const result = Object.create(Object.getPrototypeOf(record));
  for (const key of Object.keys(record)) writeOwn(result, key, record[key]);
  return result;
}

/** The container holding a pointer's last token, when every step is an own entry. */
function parentOf(document: unknown, pointer: string, editing = false) {
  const tokens = pointerTokens(pointer);
  if (!tokens || tokens.length === 0) return undefined;
  let owner = document;
  for (const token of tokens.slice(0, -1)) {
    if (!isPlainContainer(owner) || !hasOwnEntry(owner, token)) return undefined;
    const child = readOwn(owner, token);
    if (editing && isPlainContainer(child)) {
      const copy = Array.isArray(child) ? child.slice() : detachRecord(child);
      if (Array.isArray(owner)) owner[Number(token)] = copy;
      else writeOwn(owner, token, copy);
      owner = copy;
    } else owner = child;
  }
  const key = tokens[tokens.length - 1];
  return isPlainContainer(owner) && hasOwnEntry(owner, key) ? { owner, key } : undefined;
}

/** True when a pointer reaches an own entry of plain containers in the document. */
export function hasEntryAt(document: unknown, pointer: string): boolean {
  return pointer === '' || parentOf(document, pointer) !== undefined;
}

/**
 * Deletes the object key a pointer names and returns its value. Array items are never removed,
 * because that would shift every later index.
 */
export function removeEntryAt(document: unknown, pointer: string): { value: unknown } | undefined {
  const slot = parentOf(document, pointer, true);
  if (!slot || Array.isArray(slot.owner)) return undefined;
  const value = slot.owner[slot.key];
  delete slot.owner[slot.key];
  return { value };
}

/** Sets an own key on a plain object, including keys such as `__proto__`. */
export function setOwn(owner: Record<string, unknown>, key: string, value: unknown): void {
  writeOwn(owner, key, value);
}
