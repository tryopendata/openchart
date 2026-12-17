/** Publisher code draws an overlay with resolved positions and previews an editor gesture. */
import { elementRef, type ChartSpec, type GeoMapSpec } from '@opendata-ai/openchart-core';
import {
  compileChart,
  compileGeoMap,
  createAnnotationEditContext,
  previewConnectorOffset,
} from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';

const viewport = { width: 680, height: 400 };
const spec: ChartSpec = {
  mark: 'point',
  data: [{ x: 0, y: 0 }, { x: 10, y: 10 }],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  annotations: [{
    type: 'text', id: 'callout', text: 'Midpoint', x: 5, y: 5,
    anchor: 'left', offset: { dx: -40, dy: -40 }, connector: { type: 'curve' }, dot: true,
  }],
};

/** Read a chart's plot, the moved endpoint, and the rendered geography. */
export default function geometry(map: GeoMapSpec) {
  const layout = compileChart(spec, viewport);
  const context = createAnnotationEditContext(layout, spec);
  const preview = previewConnectorOffset(context, elementRef.annotation(0, 'callout'), 'to', { dx: 12, dy: 15 });
  const { x, y, width, height } = layout.area;
  const [flow] = compileGeoMap(map, viewport).lineMarks;
  return {
    plot: [x, y, width, height],
    original: layout.annotations[0].dot,
    moved: preview.dot,
    centerline: flow.centerline,
    outline: flow.shape,
    svg: renderStaticSVG(map, viewport),
  };
}
