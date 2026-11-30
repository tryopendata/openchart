import { describe, expect, it } from 'vitest';
import { bidirectionalSweep, placeEndpointEntries } from '../placement';

describe('placeEndpointEntries', () => {
  it('keeps highlighted positions, resolves ties upward and drops distant muted labels', () => {
    const entries = [
      { naturalTop: 200, muted: false }, // B
      { naturalTop: 200, muted: true }, // A
      { naturalTop: 360, muted: true }, // C
      { naturalTop: 200, muted: true }, // D
      { naturalTop: 200, muted: true }, // E
      { naturalTop: 0, muted: true }, // F
    ].map((entry) => ({ ...entry, height: 40 }));
    expect(placeEndpointEntries(entries, 0, 400)).toEqual([200, 160, 360, 240, null, 0]);
  });

  it('matches the existing sweep without muted entries', () => {
    const entries = [200, 210, 220].map((naturalTop, index) => ({
      naturalTop,
      height: 40,
      index,
      muted: false,
    }));
    expect(placeEndpointEntries(entries, 0, 260)).toEqual(bidirectionalSweep(entries, 0, 260));
  });

  it('drops a muted box that cannot fit and clamps anchors before measuring distance', () => {
    expect(placeEndpointEntries([{ naturalTop: -30, height: 40, muted: true }], 0, 100)).toEqual([
      0,
    ]);
    expect(placeEndpointEntries([{ naturalTop: 0, height: 110, muted: true }], 0, 100)).toEqual([
      null,
    ]);
  });
});
