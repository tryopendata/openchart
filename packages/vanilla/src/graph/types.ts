/**
 * Shared types for the graph adapter.
 *
 * These extend the engine's compiled types with positional information set by
 * the force simulation at runtime. The engine produces CompiledGraphNode/Edge
 * objects with visual properties but no x/y coords. After simulation, we get
 * PositionedNode/Edge that the canvas renderer can draw.
 */

import type { ResolvedTheme } from '@opendata-ai/openchart-core';
import type { CompiledGraphEdge, CompiledGraphNode } from '@opendata-ai/openchart-engine';
import type { FocusSnapshot } from './focus-transition';

/**
 * A programmatic highlight target. Resolved once at call time into a node id set
 * and rendered through the focus model (eased crossfade). See
 * `GraphInstance.highlight`.
 *
 * Lives here rather than in `graph-mount` so `graph/highlight.ts`, which both
 * the 2D and 3D mounts consume, does not have to import upward from the layer
 * that consumes it.
 */
export type GraphHighlightTarget =
  | { nodeIds: string[] }
  | { category: { field: string; value: string | string[] } }
  | { neighborsOf: string; includeSelf?: boolean };

/**
 * The camera payload both renderers report through `getCamera()` and
 * `onCameraChange`.
 *
 * `x`/`y`/`k` are always present. In 2D they are the d3 zoom transform: `x`/`y`
 * are the translate in pixels, `k` the zoom scalar. In 3D they describe a pose
 * instead: `x`/`y` are the look-at point in world units and `k` is
 * `FIT_DISTANCE / cameraDistance`, so the sign convention still matches.
 *
 * `position` and `target` are present ONLY in 3D, which is why they are
 * optional here. Persisted camera state has to be keyed on the dimension it
 * came from before it is restored.
 */
export interface GraphCamera {
  x: number;
  y: number;
  k: number;
  /** 3D only: the camera's world-space position. */
  position?: { x: number; y: number; z: number };
  /** 3D only: the world-space point the camera looks at. */
  target?: { x: number; y: number; z: number };
}

/**
 * A `flyTo` destination: a `GraphCamera` with an optional `k` (omit it to keep
 * the current zoom/distance). The 3D pose fields are accepted here so a
 * `getCamera()` result round-trips unchanged; the 2D renderer ignores them.
 */
export interface GraphFlyTarget extends Omit<GraphCamera, 'k'> {
  k?: number;
}

/** A compiled node with simulation-assigned x/y position. */
export interface PositionedNode extends CompiledGraphNode {
  x: number;
  y: number;
  /** Stable construction order, used to stagger the entrance reveal. */
  index: number;
}

/** A compiled edge with resolved source/target screen positions. */
export interface PositionedEdge extends CompiledGraphEdge {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
}

/**
 * Complete render state passed to the canvas renderer each frame.
 *
 * Assembled by the graph mount from simulation positions, interaction state,
 * and theme. The renderer is stateless -- it draws whatever this says.
 */
export interface GraphRenderState {
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  transform: { x: number; y: number; k: number };
  hoveredNodeId: string | null;
  hoveredEdgeId: string | null;
  selectedNodeIds: Set<string>;
  adjacencyMap: Map<string, Set<string>>;
  theme: ResolvedTheme;
  /** Contrast-adjusted resting tier from the mounted graph's compiled strokes. */
  restingEdgeAlpha?: number;
  searchMatches: Set<string> | null;
  /**
   * Node ids that never dim under a highlight/filter -- currently just the
   * graph's `seedNode`. Constant per compilation, which is why it lives here
   * and not on `FocusSnapshot` (no change to focusSnapshotsEqual /
   * emptyFocusSnapshot / deriveFocus).
   *
   * The seed is deliberately NOT unioned into the highlight set:
   * `composeStandingFocus` expands the core set to `core ∪ neighbors(core)`,
   * and a seed node is by construction a hub, so unioning it there would light
   * most of the graph and silently defeat the category filter. Exempting at the
   * dim-tier decision keeps the seed lit without lighting its neighborhood.
   *
   * Scope: every focus-driven dim -- highlight, category filter, hover, and
   * selection. The seed is an always-visible anchor, not a per-interaction
   * emphasis. Search dimming is the one exception: it runs through
   * `searchMatches` as a separate alpha multiplier and is untouched, because a
   * seed that doesn't match the query should not pretend to.
   */
  exemptIds?: Set<string>;
  /** True during active pan/zoom gestures. Renderer skips labels and glow. */
  isGesturing: boolean;
  /** Whether the OpenChart watermark is enabled. */
  watermark: boolean;
  /**
   * Active focus crossfade. When present and `t < 1`, the renderer blends edge
   * and node alphas between `prev` and the current (`hoveredNodeId`-derived)
   * focus state. Absent or `t >= 1` → the fast 3-bucket steady-state path.
   */
  focus?: {
    /** Eased 0..1 progress from `prev` toward the current focus state. */
    t: number;
    /** The focus snapshot being faded away from. */
    prev: FocusSnapshot;
    /** The focus snapshot being faded toward. */
    next: FocusSnapshot;
  };
  /**
   * Per-node hover radius scale (1 → 1.15), keyed by node id. Present only while
   * a hovered node's radius tween is mid-flight; routes those nodes through the
   * special-draw path. Absent → no per-node scaling.
   */
  hoverRadiusScale?: Map<string, number>;
  /** The node dim opacity tier (interaction.dimOpacity; default 0.15). */
  dimOpacity: number;
  /**
   * Entrance reveal state. Present only while the entrance choreography runs.
   * `t` is a mount-level 0→1 progress; the renderer pops node scale/alpha, lags
   * edges 30%, and fades labels by it. When `stagger` is true the renderer applies
   * a per-node staggered pop (quantized for batching) using `order` (stagger rank,
   * hash-scattered) and `offsets` (convergence drift vectors); when false a
   * single global fade. Absent or `t >= 1` → render as settled.
   */
  entrance?: {
    t: number;
    stagger: boolean;
    order?: Map<string, number>;
    offsets?: Map<string, { x: number; y: number }>;
  };
  /**
   * Per-node enter-fade alphas for a data update (node id → 0..1), present only
   * while newly-added nodes are fading in. Quantized to a few buckets (mirroring
   * the entrance quantization) so canvas fill-batching survives. A node absent
   * from the map renders at full alpha. Multiplied into node/label alpha and
   * (for connected edges) edge alpha.
   */
  enterAlpha?: Map<string, number>;
  /**
   * Exit ghosts for a data update: nodes/edges removed by the update, drawn
   * FIRST/UNDER the live marks and NOT hit-tested, fading out over exit.duration.
   * Absent once the exit fade completes.
   */
  exiting?: {
    nodes: PositionedNode[];
    edges: PositionedEdge[];
    /** Global 0..1 fade for the ghosts (1 = fully visible, 0 = gone). */
    alpha: number;
  };
}
