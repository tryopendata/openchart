/* GENERATED FILE, do not edit. Source: the stops in packages/core/src/motion/keyframes.ts. Regenerate: bun run generate:motion */

import type { KeyframeName } from './keyframes';

/**
 * When each keyframe stops changing, as shares of its duration: its non-opacity
 * properties at geometryFraction and its own opacity at opacityFraction (0 when
 * none animate). Entrance timing reads this so it never loads the frames.
 */
export const KEYFRAME_SETTLE: Readonly<
  Record<KeyframeName, readonly [geometryFraction: number, opacityFraction: number]>
> = {
  'oc-enter-bar': [1, 0],
  'oc-enter-bar-h': [1, 0],
  'oc-enter-stack': [1, 0],
  'oc-enter-stack-h': [1, 0],
  'oc-enter-line': [1, 0.15],
  'oc-enter-point': [1, 1],
  'oc-enter-map-fill': [1, 1],
  'oc-enter-map-line': [1, 0],
  'oc-enter-map-point': [1, 1],
  'oc-enter-pop': [1, 1],
  'oc-enter-cell': [1, 1],
  'oc-enter-arc': [1, 1],
  'oc-enter-fade-only': [0, 1],
  'oc-enter-fade': [1, 1],
  'oc-enter-rise': [1, 0],
  'oc-enter-slide': [1, 0],
  'oc-table-enter-row': [1, 0],
  'oc-table-enter-bar-fill': [1, 0],
  'oc-pulse': [1, 0],
  'oc-tooltip-in': [1, 1],
};
