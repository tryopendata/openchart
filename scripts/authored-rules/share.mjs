/**
 * Plans what the rules module declares once and reuses: runs of properties that several property
 * records list in the same order, such as the encoding channels every chart mark repeats or the
 * paint properties that end every mark definition, and required-key lists several rules repeat.
 *
 * Sizes are estimates of minified bytes, used only to rank candidates and to skip sharing that
 * would cost more than it saves.
 */

/** Fewest properties worth sharing as one run. */
const MIN_RUN = 2;
/** Bytes beside each key in a record: a colon, a comma and a short minified name. */
const ENTRY_COST = 4;
/** Bytes each use of a shared declaration adds: its name, a comma and its share of the join. */
const USE_COST = 4;
/** Bytes a shared declaration adds: its name, `=`, its brackets and a comma. */
const DECLARATION_COST = 6;

/**
 * Plans the sharing for every emitted node.
 *
 * @param emitted - Every representative the module writes, in output order.
 * @param canon - Maps each node to its representative.
 * @returns `segmentsOf`, each node's property segments; `lists`, the JSON text of each required
 *   list to share; and `fragmentUses`, how many records use each shared run.
 */
export function planSharing(emitted, canon) {
  const withProperties = emitted.filter((node) => node.p);
  const records = withProperties.map((node) =>
    Object.entries(node.p).map(([key, child]) => [key, canon.get(child)]),
  );
  const plans = shareRuns(records);
  const fragmentUses = new Map();
  for (const segments of plans)
    for (const { fragment } of segments)
      if (fragment) fragmentUses.set(fragment, (fragmentUses.get(fragment) ?? 0) + 1);
  return {
    segmentsOf: new Map(withProperties.map((node, index) => [node, plans[index]])),
    lists: shareLists(emitted.filter((node) => node.r).map((node) => node.r)),
    fragmentUses,
  };
}

/**
 * Splits property records into segments, replacing the most valuable shared runs with fragments
 * until no run saves bytes. A segment is `{ entries, fragment }`: `fragment` is null for
 * properties kept in place, and otherwise the shared fragment object, the same object in every
 * record that uses it.
 *
 * @param records - One `[key, child]` entry list per record, in output order. A child is
 *   compared by identity, so pass canonical nodes.
 * @returns The segments of each record, in the order of `records`.
 */
function shareRuns(records) {
  const tokenOf = tokenizer(records);
  let plans = records.map((entries) => [{ entries, fragment: null }]);
  for (let run = bestRun(plans, tokenOf); run; run = bestRun(plans, tokenOf)) {
    const fragment = { entries: run.entries };
    plans = plans.map((segments) =>
      segments.flatMap((segment) => splitAround(segment, run.key, fragment, tokenOf)),
    );
  }
  return plans;
}

/**
 * Picks the required-key lists worth one shared declaration.
 *
 * @param lists - Every required list the module emits, as arrays of keys.
 * @returns The JSON text of each list to share.
 */
function shareLists(lists) {
  const uses = new Map();
  for (const list of lists) {
    const text = JSON.stringify(list);
    uses.set(text, (uses.get(text) ?? 0) + 1);
  }
  const shared = new Set();
  for (const [text, count] of uses)
    if (saving(text.length, count) > 0) shared.add(text);
  return shared;
}

function saving(bytes, uses) {
  return bytes * (uses - 1) - uses * USE_COST - DECLARATION_COST;
}

// Numbers each distinct (key, child) pair, and marks pairs only one record holds as `null`, since
// no run through them can repeat.
function tokenizer(records) {
  const childIds = new Map();
  const tokens = new Map();
  const holders = new Map();
  const textOf = ([key, child]) => {
    if (!childIds.has(child)) childIds.set(child, childIds.size);
    return `${JSON.stringify(key)}:${childIds.get(child)}`;
  };
  for (const entries of records)
    for (const text of entries.map(textOf)) holders.set(text, (holders.get(text) ?? 0) + 1);
  for (const [text, count] of holders) tokens.set(text, count > 1 ? `${tokens.size}` : null);
  return (entry) => tokens.get(textOf(entry));
}

// Record keys are distinct, so a run occurs at most once per record and counting is per segment.
function bestRun(plans, tokenOf) {
  const runs = new Map();
  for (const segments of plans)
    for (const { entries, fragment } of segments) {
      if (fragment) continue;
      const tokens = entries.map(tokenOf);
      for (let start = 0; start < tokens.length; start++) {
        let key = '';
        let bytes = 0;
        for (let end = start; end < tokens.length && tokens[end] !== null; end++) {
          key += `${tokens[end]},`;
          bytes += entries[end][0].length + ENTRY_COST;
          if (end + 1 - start < MIN_RUN) continue;
          const run = runs.get(key) ?? { key, bytes, uses: 0, entries: entries.slice(start, end + 1) };
          run.uses++;
          runs.set(key, run);
        }
      }
    }
  let best = null;
  for (const run of runs.values())
    if (saving(run.bytes, run.uses) > (best ? saving(best.bytes, best.uses) : 0)) best = run;
  return best;
}

function splitAround(segment, runKey, fragment, tokenOf) {
  if (segment.fragment) return [segment];
  const tokens = segment.entries.map((entry) => `${tokenOf(entry)},`);
  const count = fragment.entries.length;
  const start = tokens.findIndex((_, at) => tokens.slice(at, at + count).join('') === runKey);
  if (start < 0) return [segment];
  const before = segment.entries.slice(0, start);
  const after = segment.entries.slice(start + count);
  return [
    ...(before.length ? [{ entries: before, fragment: null }] : []),
    { entries: fragment.entries, fragment },
    ...(after.length ? [{ entries: after, fragment: null }] : []),
  ];
}
