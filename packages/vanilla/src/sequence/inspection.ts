/** Narrow reader state to the observations in a settled sequence layout. */
import type {
  ReaderSelection,
  ReaderSlice,
  ReaderSliceSelection,
} from '@opendata-ai/openchart-core';
import type { ReaderSliceIndex } from '@opendata-ai/openchart-engine';

// A malformed controlled command must not clear a valid selection.
function isRecord(value: unknown): boolean {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Check the selection envelope before resolving any externally supplied keys. */
export function validSelection(selection: ReaderSelection | ReaderSliceSelection): boolean {
  return (
    Array.isArray(selection?.pinned) &&
    selection.pinned.every(isRecord) &&
    (selection.preview === null || isRecord(selection.preview)) &&
    typeof selection.announcement === 'string'
  );
}

/** Resolve stored identities against current data, discarding unavailable pins and previews. */
export function visibleSelection<T>(
  selection: { preview: T | null; pinned: T[]; announcement: string },
  resolve: (item: T) => T | null,
) {
  const pinned = selection.pinned.flatMap((item) => resolve(item) ?? []);
  const preview = selection.preview && resolve(selection.preview);
  return {
    pinned,
    preview,
    announcement:
      pinned.length < selection.pinned.length || (selection.preview && !preview)
        ? ''
        : selection.announcement,
  };
}

/**
 * Keep keyboard, hit testing and lookup by key on the same visible dates.
 * The ordinary index also holds filtered rows so non-sequence charts can restore them.
 */
export function visibleSlices(
  index: ReaderSliceIndex,
  keys?: ReadonlySet<string>,
): ReaderSliceIndex {
  const byKey = new Map<string, ReaderSlice>();
  const panels = index.panels.map((panel) => {
    const positions: number[] = [];
    const slices: ReaderSlice[] = [];
    for (const [i, slice] of panel.slices.entries()) {
      const members = slice.members.flatMap((member) => {
        const observations = member.observations.filter(
          (item) => item.state === 'visible' && (!keys || keys.has(item.observation)),
        );
        return observations.length ? [{ ...member, observations }] : [];
      });
      if (!members.length) continue;
      const current = { ...slice, members };
      byKey.set(slice.key, current);
      positions.push(panel.positions[i]);
      slices.push(current);
    }
    return { ...panel, positions, slices };
  });
  return { ...index, panels, byKey };
}
