/** Geometry shared with version-matched renderers during camera and annotation updates. */
export { inverseReferenceOffset } from './annotations/edit-context';
export { automaticControlPoint, refreshConnector } from './annotations/geometry';
export { interpolateAnnotationGeometry } from './annotations/interpolate';
/** Keep the range placement preview at the same opacity as the committed band. */
export { defaultRangeOpacity } from './annotations/range-paint';
export { compileSizedBarList } from './barlist/compile-barlist';
export { readerChart } from './compile/reader-chart';
export { assertChartInput } from './compiler/chart-kind';
export { draftLayerTheme, layerShapes } from './compiler/layer-scope';
export { resolveExactFormatter } from './format/field-format';
export { cubicPath, flowShapeFromPath } from './geo/line-geometry';
/** Share the CSS variable grammar with detached exporters. */
export { substitute as substitutePaintReferences } from './paint/expression';
/** Resolve authored paint expressions for one render, as a copy of the spec and option theme. */
export {
  type NormalizedPaint,
  normalizePaint,
  type PaintExpressionResolver,
  type PaintScopeOptions,
  type UnresolvedPaint,
} from './paint/normalize';
