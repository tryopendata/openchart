import type {
  ArcMark,
  Mark,
  MotionPhase,
  Point,
  RectMark,
  ResolvedAnnotation,
  UpdateTimeline,
} from '@opendata-ai/openchart-core';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * Snapshot of in-flight tween geometry, keyed by mark key.
 * Used for interruption retargeting: the next transition starts from
 * whatever position the previous transition had reached. Area crossfades
 * also carry their visible outgoing paints into the next fade.
 */
export type GeometrySnapshot = Map<string, SnapshotGeometry> & {
  facetAreas?: Map<string, Map<string, AreaSnapshot>>;
  areaGhosts?: Map<string | undefined, AreaGhostPaint[]>;
};

export interface AreaSnapshot {
  type: 'area';
  d: string;
  topD?: string;
  points?: Point[];
  bottomPoints?: Point[];
  pointKeys?: string[];
  opacity?: number;
  stackFade?: boolean;
}

export interface AreaGhostPaint {
  mark: Mark;
  opacity: number;
}

export type SnapshotGeometry =
  | { type: 'attribute'; value: number }
  | { type: 'rect'; x: number; y: number; width: number; height: number }
  | {
      type: 'point';
      cx: number;
      cy: number;
      r?: number;
      /** How far a point still fading in had got, as a share of its full
       *  opacity. Absent once it is fully drawn. */
      opacity?: number;
    }
  | { type: 'rule'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'tick'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'textMark'; x: number; y: number }
  | { type: 'line'; d: string; points?: Point[]; pointKeys?: string[] }
  | AreaSnapshot
  | {
      type: 'arc';
      startAngle: number;
      endAngle: number;
      innerRadius: number;
      outerRadius: number;
      /** Pie center at capture time, so an interrupted transition whose
       *  center shifted (e.g. legend rows changed) retargets translate too. */
      cx: number;
      cy: number;
    };

export interface TransitionHandle {
  cancel(): void;
  readonly running: boolean;
  /** Capture current interpolated geometry for all in-flight tweens. */
  snapshot(): GeometrySnapshot;
  /**
   * Apply the transition's DOM state at an explicit elapsed time (ms), without
   * the rAF clock. Only meaningful when the transition was started with
   * `manual: true` (which suppresses the internal rAF loop). Used by headless
   * frame capture (GIF export) to sample the tween deterministically at each
   * frame's timestamp. Returns true while the transition is still in progress
   * (elapsed < total), false once it has reached its end.
   */
  step(elapsedMs: number): boolean;
  /** The transition's total duration in ms (see `updateTimeline`). */
  readonly totalMs: number;
}

/** One update transition's phases and where each track sits on its clock. */
export interface TransitionClock extends UpdateTimeline {
  update: MotionPhase;
  exit: MotionPhase;
}

// ---------------------------------------------------------------------------
// Internal types for tweens
// ---------------------------------------------------------------------------

export interface RectGeom {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RectTween {
  tweenType: 'rect';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  from: RectGeom;
  to: RectGeom;
  mark: RectMark;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
  /**
   * Fill opacity endpoints, set only when they differ between prev and next
   * (a histogram gaining or losing a color group). Distinct from
   * `fromOpacity`/`toOpacity`, which drive element opacity on enter/exit.
   */
  fromFillOpacity?: number;
  toFillOpacity?: number;
  /** Cached `el.querySelector('rect, path')`, resolved once at construction so
   *  per-frame writes and the final snap never re-query the DOM. */
  shapeEl?: SVGElement | null;
  /**
   * Reused scratch object for the partial-corner-radius path rebuild, holding
   * a copy of `mark` whose x/y/width/height get overwritten each frame instead
   * of spreading a fresh `{...mark, ...geom}` object every tick. Only set when
   * the mark actually has partial corner rounding.
   */
  cornerScratch?: RectMark;
}

export interface LineTween {
  pointKeys?: string[];
  /** Label series carried by an outgoing line, whose DOM key is stripped. */
  seriesKey?: string;
  tweenType: 'line';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  fromPts: Point[];
  toPts: Point[];
  /** The final mark's points (may differ from toPts which is the normalized array). */
  finalPoints: Point[];
  interpolate?: string;
  ghost?: SVGElement;
  /**
   * Set on an exit ghost that is crossfading into its own replacement (a
   * frozen interrupted path, or a path redrawn instead of morphed). It fades
   * out on the replacement's enter clock, so the two cross over instead of
   * leaving a gap; it is not a removal and does not hold survivors.
   */
  crossfade?: boolean;
  fromOpacity?: number;
  toOpacity?: number;
  /** Cached `el.querySelector('path')`, resolved once at construction. */
  pathEl?: SVGElement | null;
  /** Stroke width endpoints when a highlight/mute transition changes line weight. */
  fromStrokeWidth?: number;
  toStrokeWidth?: number;
  /** Reused per-frame interpolation buffer, sized to `fromPts`/`toPts` length. */
  ptsBuffer?: Point[];
}

export interface AreaTween {
  pointKeys?: string[];
  tweenType: 'area';
  kind: 'update' | 'enter';
  el: SVGElement;
  fromTop: Point[];
  toTop: Point[];
  fromBottom: Point[];
  toBottom: Point[];
  /** Final mark's points for the exact path at t=1. */
  finalTopPoints: Point[];
  finalBottomPoints: Point[];
  interpolate?: string;
  /** Whether to also write the topPath stroke element. */
  hasStroke: boolean;
  fromOpacity?: number;
  toOpacity?: number;
  facetKey?: string;
  stackFade?: boolean;
  /** Top strokes and dots that fade with a reordered stack's bands. */
  opacityPeers?: SVGElement[];
  /** Fill opacity endpoints when a highlight/mute transition changes band opacity. */
  fromFillOpacity?: number;
  toFillOpacity?: number;
  /** Top-edge stroke width endpoints when highlight seams appear or clear. */
  fromStrokeWidth?: number;
  toStrokeWidth?: number;
  /** Cached `el.querySelectorAll('path')` results, resolved once at construction. */
  fillPathEl?: SVGElement | null;
  topPathEl?: SVGElement | null;
  /** Reused per-frame interpolation buffers for top/bottom point arrays. */
  topBuffer?: Point[];
  bottomBuffer?: Point[];
}

/** A frozen area or overlay that fades without changing its path or paint. */
export interface AreaGhostTween {
  tweenType: 'areaGhost';
  kind: 'exit';
  el: SVGElement;
  mark: Mark;
  facetKey?: string;
  /** Crossfade ghosts use the enter clock and never delay surviving marks. */
  crossfade: boolean;
  fromOpacity: number;
  toOpacity: number;
}

/** Angle/radius geometry for an arc slice, interpolated per frame and
 *  rebuilt into an SVG path via the engine's `buildArcPath`. */
export interface ArcGeom {
  startAngle: number;
  endAngle: number;
  innerRadius: number;
  outerRadius: number;
}

export interface ArcTween {
  tweenType: 'arc';
  kind: 'update' | 'enter' | 'exit';
  /** The `<g class="oc-mark-arc">` group; the path child gets the tweened d. */
  el: SVGElement;
  from: ArcGeom;
  to: ArcGeom;
  /** Group translate, tweened when the pie center shifts between layouts. */
  fromCenter: Point;
  toCenter: Point;
  mark: ArcMark;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
}

export interface PointTween {
  tweenType: 'point';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  fromCx: number;
  fromCy: number;
  toCx: number;
  toCy: number;
  fromR?: number;
  toR?: number;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
  /** Whether this point has a renderer-set opacity (e.g. suppressed under endpoint marker). */
  suppressedOpacity?: string;
}

export interface RuleTween {
  tweenType: 'rule';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  fromX1: number;
  fromY1: number;
  fromX2: number;
  fromY2: number;
  toX1: number;
  toY1: number;
  toX2: number;
  toY2: number;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
  /** Cached `resolveLineElement(el)`, resolved once at construction. */
  lineEl?: SVGElement;
}

export interface TickTween {
  tweenType: 'tick';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  fromX1: number;
  fromY1: number;
  fromX2: number;
  fromY2: number;
  toX1: number;
  toY1: number;
  toX2: number;
  toY2: number;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
  /** Cached `resolveLineElement(el)`, resolved once at construction. */
  lineEl?: SVGElement;
}

export interface TextMarkTween {
  tweenType: 'textMark';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
}

export interface AxisTickTween {
  tweenType: 'axisTick';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  /** Position attribute name: 'x' for x-axis ticks, 'y' for y-axis ticks. */
  posAttr: string;
  fromPos: number;
  toPos: number;
  /** Whether to crossfade instead of slide (for rotated labels). */
  crossfade: boolean;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
}

export interface GridlineTween {
  tweenType: 'gridline';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  /** Which attrs to tween: 'y' for horizontal gridlines, 'x' for vertical. */
  orientation: 'x' | 'y';
  fromPos: number;
  toPos: number;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
}

/**
 * Fill/stroke interpolation, kept separate from the geometry tweens rather
 * than bolted onto each of them.
 *
 * Color is orthogonal to geometry: a highlight mute recolors marks that do not
 * move, and a normal data update moves marks that do not recolor. Threading
 * from/to colors through all nine geometry variants would touch every builder
 * to express something none of them need. A parallel tween on the same rAF
 * loop composes instead -- a mark that both moves and recolors simply gets two
 * tweens, each doing one job.
 *
 * Targets the shape element (rect/path/circle/line) rather than the mark <g>,
 * since that is where the renderer writes fill and stroke.
 */
export interface ColorTween {
  tweenType: 'color';
  kind: 'update';
  el: SVGElement;
  attr: 'fill' | 'stroke';
  from: string;
  to: string;
  /**
   * `interpolateRgb(from, to)`, built once at construction so the per-frame
   * step doesn't re-parse both colors every tick.
   */
  interpolator: (t: number) => string;
  /** Never set; present so the shared opacity step can read the union. */
  fromOpacity?: number;
  toOpacity?: number;
}

/**
 * Annotation enter/update/exit. Entering annotations fade in, surviving ones
 * tween to their new position, exiting ones fade out.
 */
export interface AnnotationTween {
  tweenType: 'annotation';
  kind: 'update' | 'enter' | 'exit';
  el: SVGElement;
  before?: ResolvedAnnotation;
  after?: ResolvedAnnotation;
  background?: string;
  ghost?: SVGElement;
  fromOpacity?: number;
  toOpacity?: number;
}

/**
 * The slice of `ScatterCanvasLayer` a transition needs.
 *
 * Declared structurally here rather than imported from `./scatter-canvas/layer`
 * so the dependency runs one way: the layer knows nothing about transitions,
 * and transitions know nothing about how the layer is built.
 */
export interface CanvasLayerLike {
  state: {
    marks: {
      n: number;
      x: Float32Array;
      y: Float32Array;
      r: Float32Array;
      keys: (string | undefined)[];
    };
    gridlines: { orient: 'x' | 'y'; position: number; alpha: number }[];
    enterAlpha: Float32Array | null;
    exiting: {
      x: Float32Array;
      y: Float32Array;
      r: Float32Array;
      fill: string[];
      alpha: number;
      fromAlpha: Float32Array | null;
    } | null;
  };
  repaint(): void;
  rebuildIndex(): void;
  setInteractionSuspended(suspended: boolean): void;
}

/**
 * Gridline enter/update/exit for a canvas mark layer.
 *
 * Same value-keyed matching as the SVG path (`computeGridlineDeltas`), writing
 * interpolated position and alpha into `layer.state.gridlines` instead of onto
 * `<line>` elements. Tick LABELS keep their SVG tween and share this clock, so
 * a label and its gridline never separate.
 */
export interface CanvasGridlinesTween {
  tweenType: 'canvasGridlines';
  kind: 'update';
  layer: CanvasLayerLike;
  /** Index into `layer.state.gridlines`, one entry per gridline it drives. */
  index: Uint32Array;
  fromPos: Float32Array;
  toPos: Float32Array;
  fromAlpha: Float32Array;
  toAlpha: Float32Array;
  /** Never set; present so the shared opacity step can read the union. */
  fromOpacity?: number;
  toOpacity?: number;
}

/**
 * Point enter/update/exit for a canvas mark layer.
 *
 * One tween record covers EVERY point, not one per point: at 4k+ marks the
 * per-tween array walk and the per-point closure allocation are the frame
 * budget. Geometry is packed into parallel typed arrays and lerped inline, and
 * the results are written straight into the layer's SoA -- no DOM, no objects,
 * no allocation per frame.
 */
export interface CanvasPointsTween {
  tweenType: 'canvasPoints';
  /**
   * Always `'update'`: enters and exits are folded into this single record and
   * timed internally against their own phase clocks. `kind` still has to be a
   * union member so the shared `applyTweenState` prologue can read it.
   */
  kind: 'update';
  layer: CanvasLayerLike;
  /** Index into the layer's SoA per SURVIVING point. */
  soaIndex: Uint32Array;
  fromCx: Float32Array;
  fromCy: Float32Array;
  fromR: Float32Array;
  toCx: Float32Array;
  toCy: Float32Array;
  toR: Float32Array;
  /** Key per surviving point, parallel to `soaIndex`, for `snapshot()`. */
  soaKeys: string[];
  /**
   * Alpha each survivor starts from, parallel to `soaIndex`: below 1 for a
   * point an interrupted update was still fading in, which finishes its fade on
   * the survivors' clock. Null when no survivor carries one.
   */
  fromAlpha: Float32Array | null;
  /** Index into the layer's SoA per ENTERING point (fades in, does not move). */
  enterSoaIndex: Uint32Array;
  /**
   * Exit ghost state, painted under the live points where each point was last
   * drawn: the PREV layout, or an interrupted transition's snapshot, whose
   * drawn alpha a ghost still fading in starts from (`fromAlpha`).
   * Preallocated once; only `.alpha` is mutated per frame (the geometry arrays
   * never change, and allocating a fresh record at 60fps is exactly the cost
   * the typed-array design avoids). Null when nothing exits.
   */
  exitState: {
    x: Float32Array;
    y: Float32Array;
    r: Float32Array;
    fill: string[];
    alpha: number;
    fromAlpha: Float32Array | null;
  } | null;
  /** Never set; present so the shared opacity step can read the union. */
  fromOpacity?: number;
  toOpacity?: number;
}

export type Tween =
  | RectTween
  | LineTween
  | AreaTween
  | AreaGhostTween
  | ArcTween
  | PointTween
  | RuleTween
  | TickTween
  | TextMarkTween
  | AxisTickTween
  | GridlineTween
  | ColorTween
  | AnnotationTween
  | CanvasPointsTween
  | CanvasGridlinesTween;
