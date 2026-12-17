/**
 * Decides whether an attribute mutation on a watched ancestor can change what a publisher
 * supplies to a mount. OpenChart's own writes (private `--_oc-*` properties, `data-oc-*`
 * bookkeeping, re-adding a class that is already present) are not publisher input, so they
 * never trigger a resample.
 */

const PRIVATE_PROPERTY_PREFIX = '--_oc-';
const LIBRARY_DATA_PREFIX = 'data-oc-';

/** Classifies one attribute mutation record as publisher input or noise. */
export type PublisherChangeFilter = (record: MutationRecord) => boolean;

/**
 * Builds a filter for records from one document. Inline styles are compared declaration by
 * declaration through a detached probe element, so whitespace, order and private properties
 * don't count as a change.
 */
export function createPublisherChangeFilter(doc: Document): PublisherChangeFilter {
  let probe: HTMLElement | undefined;
  function publicDeclarations(text: string | null): string {
    probe ??= doc.createElement('div');
    probe.setAttribute('style', text ?? '');
    const declarations: string[] = [];
    for (let i = 0; i < probe.style.length; i++) {
      const name = probe.style.item(i);
      if (name.startsWith(PRIVATE_PROPERTY_PREFIX)) continue;
      const value = probe.style.getPropertyValue(name);
      declarations.push(`${name}:${value}!${probe.style.getPropertyPriority(name)}`);
    }
    probe.removeAttribute('style');
    return declarations.sort().join(';');
  }

  return (record) => {
    const name = record.attributeName;
    if (record.type !== 'attributes' || !name || record.attributeNamespace) return false;
    const current = (record.target as Element).getAttribute(name);
    if (current === record.oldValue) return false;
    if (name === 'class') return !sameTokens(record.oldValue, current);
    if (name === 'style')
      return publicDeclarations(record.oldValue) !== publicDeclarations(current);
    return name.startsWith('data-') && !name.startsWith(LIBRARY_DATA_PREFIX);
  };
}

function sameTokens(before: string | null, after: string | null): boolean {
  const tokens = (text: string | null) => new Set((text ?? '').split(/\s+/).filter(Boolean));
  const a = tokens(before);
  const b = tokens(after);
  return a.size === b.size && [...a].every((token) => b.has(token));
}
