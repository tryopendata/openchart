/**
 * Local collision sweep: keep each label anchored to its line's `dataY` and
 * only displace neighbors that actually overlap.
 *
 * Each entry's "natural" top is `naturalTop` (typically `dataY - fontSize/2`
 * so the label's first-line baseline-center aligns with the data point). We
 * only push neighbors apart when their stacks would collide, by the minimum
 * amount needed. This preserves the line-tracking behavior the design calls
 * for: when lines are well-separated, labels sit at their lines; when close
 * together, the sweep nudges them apart while staying near their data points.
 *
 * Algorithm:
 *   1. Sort by naturalTop ascending.
 *   2. Forward pass (top→bottom): push i down if it overlaps i-1, then clamp
 *      to `areaBottom - height` so an entry never lands below the chart.
 *   3. Reverse pass (bottom→top): push i up if it overlaps i+1, then clamp
 *      to `areaTop` so an entry never lands above the chart.
 *
 * Both passes cascade the clamp through neighbors, so a clamp at one end can
 * propagate all the way to the other when the chart is too short to fit every
 * label without overlap. (When the total stack is taller than the area, the
 * earliest entries get pinned to areaTop and overlap is unavoidable — the
 * caller has to drop entries or shrink them.)
 */
export function bidirectionalSweep(
  entries: { naturalTop: number; height: number; index: number }[],
  areaTop: number,
  areaBottom: number,
): number[] {
  const n = entries.length;
  if (n === 0) return [];

  // Sort by naturalTop ascending so neighbors in the chart are neighbors here.
  const sorted = [...entries].sort((a, b) => a.naturalTop - b.naturalTop);

  // Clamp the first edge before separating neighbors. Clamping only in the
  // reverse pass collapses multiple above-domain anchors onto the same top.
  const tops = sorted.map((e) => Math.max(areaTop, e.naturalTop));

  // Forward pass: push down only when overlapping the previous entry, then
  // cap at the chart's bottom edge so we don't run off the canvas.
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      const minTop = tops[i - 1] + sorted[i - 1].height;
      if (tops[i] < minTop) tops[i] = minTop;
    }
    const maxTop = areaBottom - sorted[i].height;
    if (tops[i] > maxTop) tops[i] = maxTop;
  }

  // Reverse pass: when the forward pass clamped a tail entry up to fit the
  // bottom edge, propagate that displacement back through the predecessors so
  // they don't overlap the now-raised tail. Then clamp at areaTop.
  for (let i = n - 1; i >= 0; i--) {
    if (i < n - 1) {
      const maxTop = tops[i + 1] - sorted[i].height;
      if (tops[i] > maxTop) tops[i] = maxTop;
    }
    if (tops[i] < areaTop) tops[i] = areaTop;
  }

  // Write back in original index order.
  const result = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    result[sorted[i].index] = tops[i];
  }
  return result;
}

/**
 * Indices of primary entries that can't fit, dropped from the end of the input
 * (series order) until the rest stack within the area. Muted entries never
 * stack: they take free gaps or drop on their own.
 */
export function overflowingPrimaries(
  entries: { height: number; muted: boolean }[],
  areaHeight: number,
): Set<number> {
  const dropped = new Set<number>();
  let total = entries.reduce((sum, entry) => sum + (entry.muted ? 0 : entry.height), 0);
  for (let index = entries.length - 1; index >= 0 && total > areaHeight; index--) {
    if (entries[index].muted) continue;
    dropped.add(index);
    total -= entries[index].height;
  }
  return dropped;
}

/**
 * Place primary names first, then fit muted names into nearby free gaps.
 * With `dropOverflow`, primaries that can't fit the area get a null top
 * instead of being pinned over their neighbors.
 */
export function placeEndpointEntries(
  entries: { naturalTop: number; height: number; muted: boolean }[],
  areaTop: number,
  areaBottom: number,
  dropOverflow = false,
): Array<number | null> {
  const dropped = dropOverflow
    ? overflowingPrimaries(entries, areaBottom - areaTop)
    : new Set<number>();
  const primary = entries.flatMap((entry, index) =>
    entry.muted || dropped.has(index) ? [] : [{ ...entry, index }],
  );
  const primaryTops = bidirectionalSweep(
    primary.map((entry, index) => ({ ...entry, index })),
    areaTop,
    areaBottom,
  );
  const result: Array<number | null> = entries.map(() => null);
  const occupied = primary.map((entry, index) => {
    const top = primaryTops[index];
    result[entry.index] = top;
    return { top, bottom: top + entry.height };
  });
  const muted = entries
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.muted)
    .sort((a, b) => a.naturalTop - b.naturalTop || a.index - b.index);
  for (const entry of muted) {
    const top = nearestFreeTop(entry, occupied, areaTop, areaBottom);
    result[entry.index] = top;
    if (top !== null) occupied.push({ top, bottom: top + entry.height });
  }
  return result;
}

function nearestFreeTop(
  entry: { naturalTop: number; height: number },
  occupied: { top: number; bottom: number }[],
  areaTop: number,
  areaBottom: number,
): number | null {
  const natural = Math.max(areaTop, Math.min(entry.naturalTop, areaBottom - entry.height));
  let best: number | null = null;
  let distance = Infinity;
  let gapStart = areaTop;
  const boxes = [...occupied].sort((a, b) => a.top - b.top);
  for (const box of [...boxes, { top: areaBottom, bottom: areaBottom }]) {
    if (box.top - gapStart >= entry.height) {
      const top = Math.max(gapStart, Math.min(natural, box.top - entry.height));
      const delta = Math.abs(top - natural);
      if (delta < distance && delta <= entry.height) {
        best = top;
        distance = delta;
      }
    }
    gapStart = Math.max(gapStart, box.bottom);
  }
  return best;
}
