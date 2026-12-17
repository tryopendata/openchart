/**
 * The documented v9 to v10 repairs. Each edits a migration copy in place and returns a record of
 * every changed pointer with its original value, so applying the records in reverse restores it.
 */
import { copyDocument, detachRecord, isPlainRecord, removeEntryAt, setOwn } from './document';
import type { SpecRepair } from './v8';

const STAGGER_PATH = '/animation/enter/stagger';

function ownRecord(owner: Record<string, unknown>, key: string) {
  const value = Object.hasOwn(owner, key) ? owner[key] : undefined;
  return isPlainRecord(value) ? value : undefined;
}

/**
 * Replaces a graph's object `animation.enter.stagger` with `true`. Graphs revealed in layout
 * order and treated every value except `false` as on, so the object's fields never applied.
 * The caller decides the document is a graph; other families implement the object form.
 */
export function repairGraphStagger(graph: Record<string, unknown>): SpecRepair[] {
  const animation = ownRecord(graph, 'animation');
  const enter = animation && ownRecord(animation, 'enter');
  const stagger = enter && ownRecord(enter, 'stagger');
  if (!animation || !enter || !stagger) return [];
  const discarded = Object.keys(stagger);
  const updated = detachRecord(animation);
  const phase = detachRecord(enter);
  setOwn(phase, 'stagger', true);
  setOwn(updated, 'enter', phase);
  setOwn(graph, 'animation', updated);
  return [
    {
      path: STAGGER_PATH,
      from: copyDocument(stagger),
      to: true,
      reason: `Graphs reveal nodes in layout order and ignored this stagger object (${
        discarded.length ? `discarded ${discarded.join(', ')}` : 'it had no fields'
      }). Only false turned the stagger off, so it becomes true.`,
    },
  ];
}

/**
 * Moves a chart's top-level string `source`, which no chart reads, into `chrome.source`, where
 * the credit renders. It runs only when the checker confirmed `/source` as an unknown key on the
 * chart root and no authored `chrome.source` exists, so a conflicting credit stays for review.
 */
export function moveChartSource(
  chart: Record<string, unknown>,
  unknownPaths: readonly string[],
): SpecRepair[] {
  if (!unknownPaths.includes('/source') || typeof chart.source !== 'string') return [];
  const hasChrome = Object.hasOwn(chart, 'chrome') && chart.chrome !== undefined;
  const chrome = hasChrome ? ownRecord(chart, 'chrome') : {};
  if (!chrome || Object.hasOwn(chrome, 'source')) return [];
  const source = chart.source;
  removeEntryAt(chart, '/source');
  const credit = detachRecord(chrome);
  setOwn(credit, 'source', source);
  setOwn(chart, 'chrome', credit);
  return [
    {
      path: '/source',
      from: source,
      to: undefined,
      reason: 'Charts never read a top-level source. The credit moved to chrome.source.',
    },
    ...(hasChrome
      ? []
      : [
          {
            path: '/chrome',
            from: undefined,
            to: {},
            reason: 'Created a chrome object for the credit.',
          },
        ]),
    {
      path: '/chrome/source',
      from: undefined,
      to: source,
      reason: 'Holds the credit moved from the top-level source.',
    },
  ];
}

/**
 * Deletes each confirmed unknown key the structural checker listed. The checker lists only keys
 * on closed objects in identified union branches, never data rows, open records or payloads.
 */
export function removeUnknownFields(
  document: unknown,
  unknownPaths: readonly string[],
): SpecRepair[] {
  const repairs: SpecRepair[] = [];
  for (const path of unknownPaths) {
    const removed = removeEntryAt(document, path);
    if (!removed) continue;
    repairs.push({
      path,
      // A shared or cyclic value may still be reachable from the copy; keep the record independent.
      from: copyDocument(removed.value),
      to: undefined,
      reason: 'Removed on request: this key is not part of the closed configuration object.',
    });
  }
  return repairs;
}
