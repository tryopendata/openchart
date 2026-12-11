/** Portable, measured map-label payload. All coordinates are map-local CSS pixels. */
import type { DesignDiagnostic } from './design';
import type { Point, Rect, TextStyle } from './layout';
import type { GeoAnchor } from './spec';

export interface GeoTextBlock {
  width: number;
  height: number;
  /** Baselines relative to the block's top-left corner. */
  lines: Array<{ text: string; x: number; y: number; style: TextStyle }>;
}
export interface GeoLabelComponent {
  index: number;
  exterior: Point[];
  holes: Point[][];
  /** Original SVG nonzero-fill orientation, preserved through normalized storage. */
  winding?: number;
  holeWindings?: number[];
}
export interface GeoLabelGeometry {
  featureId: string;
  bounds: Rect;
  canonicalAnchor?: Point;
  components?: GeoLabelComponent[];
  vertexCount: number;
  mode: 'retained' | 'fallback' | 'unresolved';
  searchLimited?: boolean;
  captureLimited?: boolean;
}
/** Map-local flow geometry for resolving the overlay at a camera scale. */
export interface GeoLineLabelGeometry {
  key: string;
  tip: Point;
  direction: Point;
  headRadius?: number;
  headCorners?: [Point, Point];
  strokeWidth: number;
  /** Shared trunks scale their filled body with the map. */
  bundled?: boolean;
  /** Closed map-local rings without repeated closing points. Empty means no paint. */
  outline?: Point[][];
  /** Maximum map-local deviation when the outline exceeds the vertex budget. */
  outlineError?: number;
  /** Path and origin width used to counter-scale the filled shape at camera settle. */
  centerline?: string;
  startWidth?: number;
  /** Authored arrow setting. A short flow can first gain its head under zoom. */
  arrow?: boolean;
  /** Compact fallback for an unavailable outline. */
  strokePath?: string;
  /** Stroke geometry from layouts serialized before filled flow shapes. */
  strokeBounds?: Rect;
  strokeSamples?: [Point, Point][];
}
/** A constant-screen circle anchored to a map-local point. */
export interface GeoSymbolObstacle {
  center: Point;
  radius: number;
  /** Vertical offset from the projected point to the circle center in screen pixels. */
  offsetY?: number;
}
/** What a label is anchored to: an authored anchor, or a placed flow line's arrow tip by its mark key. */
export type GeoLabelAnchor =
  | GeoAnchor
  | { kind: 'line'; key: string; viewId?: string; layerId?: string };
export interface GeoLabelCandidate {
  /** Stable tagged identity, distinct from authored callout and entity IDs. */
  id: string;
  kind: 'text' | 'callout';
  anchor: GeoLabelAnchor;
  text: string;
  subtitle?: string;
  priority: number;
  block: GeoTextBlock;
  /** Projected point/coordinate anchor; feature anchors use geometryId. */
  resolvedAnchor?: Point;
  /** Constant-screen radius of an anchored quantitative symbol. */
  anchorRadius?: number;
  geometryId?: string;
  minZoom?: number;
  maxZoom?: number;
  offset?: { dx: number; dy: number };
  /** Stable index into the premeasured authored callout note slots. */
  noteSlot?: number;
}
export interface GeoCalloutNoteSlot {
  id: string;
  number: number;
  bounds: Rect;
  block: GeoTextBlock;
}
export type GeoLabelVisibility =
  | 'visible'
  | 'collision'
  | 'zoom-range'
  | 'offscreen'
  | 'unresolved'
  | 'geometry-budget';
export interface GeoLabelInventoryEntry {
  id: string;
  kind: 'text' | 'callout';
  anchor: GeoLabelAnchor;
  text: string;
  subtitle?: string;
  visibility: GeoLabelVisibility;
  presentation: 'label' | 'note' | 'none';
  limitation?: 'candidate-limit' | 'vertex-limit' | 'search-limit';
}
export interface GeoPlacedLabel {
  id: string;
  anchor: Point;
  bounds: Rect;
  block: GeoTextBlock;
}
export interface GeoLabelOverlay {
  diagnostics?: DesignDiagnostic[];
  labels: GeoPlacedLabel[];
  leaders: Array<{ id: string; from: Point; to: Point }>;
  markers: Array<{ id: string; anchor: Point; number: number }>;
  notes: Array<{ id: string; slot: GeoCalloutNoteSlot }>;
  inventory: GeoLabelInventoryEntry[];
}
export interface GeoLabelsInput {
  /** Complete inventory source, including candidates beyond the visual cap. */
  candidates: GeoLabelCandidate[];
  geometries: GeoLabelGeometry[];
  viewport: Rect;
  obstacles: Rect[];
  /** Measured screen radius for fallback note markers. */
  markerRadius?: number;
  /** Base-map centers with constant-screen quantitative symbol radii. */
  symbolObstacles?: GeoSymbolObstacle[];
  /** Flow heads and filled outlines retained for camera and playback layout. */
  lineGeometry?: GeoLineLabelGeometry[];
  /** Point symbols reserved for flow labels across all playback frames. */
  linePointObstacles?: GeoSymbolObstacle[];
  noteSlots: GeoCalloutNoteSlot[];
}
export interface GeoLabelsBundle extends GeoLabelsInput {
  initialOverlay: GeoLabelOverlay;
}
export interface GeoLabelAffine {
  k: number;
  tx: number;
  ty: number;
}
