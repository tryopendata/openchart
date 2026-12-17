import type { SnapshotGeometry } from './types';

/**
 * Fraction of an interrupted fade already drawn, shared by SVG and canvas.
 * Keep it private and release it with the public geometry snapshot.
 */
export const pointFade = new WeakMap<Extract<SnapshotGeometry, { type: 'point' }>, number>();
