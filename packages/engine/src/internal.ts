/** Geometry shared with version-matched renderers during camera and annotation updates. */
export { automaticControlPoint, refreshConnector } from './annotations/geometry';
export { interpolateAnnotationGeometry } from './annotations/interpolate';
export { compileSizedBarList } from './barlist/compile-barlist';
export { assertChartInput } from './compiler/chart-kind';
export { cubicPath, flowShapeFromPath } from './geo/line-geometry';
/** Resolve authored paint expressions for one render, as a copy of the spec and option theme. */
export {
  type NormalizedPaint,
  normalizePaint,
  type PaintExpressionResolver,
  type PaintScopeOptions,
  type UnresolvedPaint,
} from './paint/normalize';
