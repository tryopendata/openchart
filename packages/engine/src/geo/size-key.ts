import type {
  GeoMapPointShape,
  MeasureTextFn,
  Rect,
  SizeLegendCircle,
  TextStyle,
} from '@opendata-ai/openchart-core';
import type { SizeLegendContent } from '../legend/size';
import { measureGeoKeyText } from './layout';
import { pointShapeBounds, pointShapePath, SPIKE_BASE_WIDTH } from './point-shapes';

const LABEL_GAP = 6;
const BASELINE_PAD = 2;
const TITLE_GAP = 6;

/** Measure and position the symbols and text of a noncircular map size key. */
export function measureGeoShapeSizeKey(
  content: SizeLegendContent,
  shape: Exclude<GeoMapPointShape, 'circle'>,
  style: TextStyle,
  measure: MeasureTextFn,
  maxWidth: number,
): SizeLegendContent & { titleLines?: string[]; titleAdvance?: number } {
  const title = content.title
    ? measureGeoKeyText(content.title, maxWidth, { ...style, fontWeight: 500 }, measure)
    : undefined;
  const { fontSize, fontWeight } = style;
  const largest = pointShapeBounds(shape, content.circles[0].radius, 0, 0);
  const baseline = (title ? title.height + TITLE_GAP : 0) + largest.height;
  const circles = layoutSizeSymbols(content.circles, shape, largest, baseline, fontSize);
  const right =
    shape === 'spike' ? circles[circles.length - 1].cx + largest.width / 2 : largest.width;
  return {
    ...content,
    circles,
    width: Math.ceil(
      Math.max(
        ...circles.map(({ label }) => right + 8 + measure(label, fontSize, fontWeight).width),
        ...(title?.lines.map((line) => measure(line, fontSize, 500).width) ?? []),
      ),
    ),
    height: Math.ceil(
      Math.max(
        baseline + BASELINE_PAD,
        ...circles.map(
          ({ label, labelY }) =>
            labelY + Math.max(fontSize, measure(label, fontSize, fontWeight).height) / 2,
        ),
      ),
    ),
    titleLines: title?.lines,
    titleAdvance: title?.advance,
  };
}

function layoutSizeSymbols(
  circles: SizeLegendCircle[],
  shape: Exclude<GeoMapPointShape, 'circle'>,
  largest: Rect,
  baseline: number,
  fontSize: number,
): SizeLegendCircle[] {
  let lastLabelY = Number.NEGATIVE_INFINITY;
  return circles.map((circle, index) => {
    const bounds = pointShapeBounds(shape, circle.radius, 0, 0);
    const cx = largest.width / 2 + (shape === 'spike' ? index * (SPIKE_BASE_WIDTH + LABEL_GAP) : 0);
    const cy = baseline - (bounds.y + bounds.height);
    const labelY = Math.max(
      baseline - bounds.height + fontSize * 0.35,
      lastLabelY + fontSize * 1.25,
    );
    lastLabelY = labelY;
    return { ...circle, cx, cy, labelY, path: pointShapePath(shape, circle.radius, cx, cy) };
  });
}
