/**
 * Compiles a map `lines` layer into flow line marks: places each row's two
 * ends (coordinates or region anchors), resolves stroke width and color, builds
 * each path through `line-geometry`, and reports rows it could not draw. The
 * map compiler calls `resolveLineScales` before planning the frame (keys need
 * the scales) and `placeLineMarks` once the projection is fitted.
 */

import type {
  CompileWarning,
  EncodingChannel,
  FieldMetadata,
  GeoMapLineMark,
  GeoMapLinesLayer,
  ResolvedTheme,
} from '@opendata-ai/openchart-core';
import type { ResolvedSizeScale } from '../compile/size-scale';
import type { MapColorScale } from './color-scale';
import type { LabelProjection } from './label-geometry';

/** What resolving a lines layer's scales needs; available before the map frame is planned. */
export interface LineScaleContext {
  theme: ResolvedTheme;
  locale?: string;
  fields?: Record<string, FieldMetadata>;
  /** Dev mode, for the color-option warnings `warnLineColorOptions` emits. */
  dev?: boolean;
}

/** How line strokes are colored, carrying what a color key needs. */
export type LineColorResolution =
  | { kind: 'fixed'; color: string }
  | {
      kind: 'categorical';
      channel: EncodingChannel;
      /** Categories in key order. */
      categories: string[];
      /** Color per category. */
      colors: Map<string, string>;
    }
  | {
      kind: 'continuous';
      channel: EncodingChannel;
      scale: MapColorScale;
      /** Finite color values seen, for the key's domain. */
      values: number[];
    };

/** A lines layer's stroke width and color scales, shared by the marks and the keys. */
export interface LineScales {
  /** The stroke width scale, or null without a `size` channel. */
  widthScale: ResolvedSizeScale | null;
  color: LineColorResolution;
  /** Color-option and scale warnings. */
  warnings: CompileWarning[];
}

/** What placing line marks needs from the map, once its primary projection is fitted. */
export interface LineLayerContext {
  /** The primary view's projection, already fitted. */
  projection: LabelProjection;
  /** True for `projection: 'identity'` (planar coordinates): great circles fall back to straight. */
  planar: boolean;
  /** Features drawn in the primary view; `feature`/`feature2` match against these only. */
  features: GeoJSON.Feature[];
  /** The map's `geo.idField`. */
  idField: string;
  /**
   * True for a lon/lat end that falls in a region moved out of the primary view
   * (an inset with `removeFromMain`): such a line is unplaced, as points are removed.
   */
  isRemovedLocation: (lonLat: [number, number]) => boolean;
  /** True when the map has `geo.insets`: adds the `MAP_LINES_VIEWS` warning. */
  hasInsets: boolean;
  theme: ResolvedTheme;
  locale?: string;
  fields?: Record<string, FieldMetadata>;
}

/** Placed line marks for the primary view. */
export interface PlacedLines {
  /** Drawable marks, widest first, `animationIndex` in draw order. */
  marks: GeoMapLineMark[];
  /** `UNPLACED_LINES`, `MAP_LINES_VIEWS` and `LINE_CURVE_FALLBACK`. */
  warnings: CompileWarning[];
}

/**
 * Resolve the width and color scales of a lines layer from its rows. Needs no
 * projection, so the map compiler can size line keys before planning the frame.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function resolveLineScales(_layer: GeoMapLinesLayer, _ctx: LineScaleContext): LineScales {
  throw new Error('not implemented');
}

/**
 * Place a lines layer in the primary view. Never throws on data: rows that
 * can't be drawn are dropped and reported in one `UNPLACED_LINES` warning.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function placeLineMarks(
  _layer: GeoMapLinesLayer,
  _scales: LineScales,
  _ctx: LineLayerContext,
): PlacedLines {
  throw new Error('not implemented');
}
