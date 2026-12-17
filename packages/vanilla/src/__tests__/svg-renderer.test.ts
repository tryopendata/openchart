/**
 * SVG renderer marks: the full pipeline spec -> compileChart -> renderChartSVG
 * -> DOM for line, bar, column, scatter, pie and multi-series charts, targeted
 * mark structure, and dual-axis marks on the right-hand scale.
 */

import { compileLayer } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import {
  rectMarkGeometries,
  rectMarkGeometry,
  rectMarkShape,
} from '../__test-fixtures__/rect-geometry';
import {
  barSpec,
  columnSpec,
  lineSpec,
  multiSeriesBarSpec,
  pieSpec,
  scatterSpec,
  singleSeriesLineSpec,
} from '../__test-fixtures__/specs';
import { renderChartSVG } from '../svg-renderer';
import { COMPILE_OPTS, renderSpec } from './svg-renderer.test-support';

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Line chart marks
// ---------------------------------------------------------------------------

describe('line chart SVG rendering', () => {
  it('renders <path> elements with valid d attribute for each series', () => {
    const { svg } = renderSpec(lineSpec);
    const paths = svg.querySelectorAll('.oc-mark-line path');
    expect(paths.length).toBeGreaterThan(0);

    for (const path of paths) {
      const d = path.getAttribute('d');
      expect(d).not.toBeNull();
      // d attribute should start with M (moveTo) and contain curve commands
      expect(d).toMatch(/^M/);
      expect(d!.length).toBeGreaterThan(5);
    }
  });

  it('creates a mark group per series in multi-series line chart', () => {
    const { svg } = renderSpec(lineSpec);
    const lineGroups = svg.querySelectorAll('.oc-mark-line');
    // lineSpec has 2 series (US and UK)
    expect(lineGroups.length).toBe(2);
  });

  it('each line mark group has a data-mark-id attribute', () => {
    const { svg } = renderSpec(lineSpec);
    const lineGroups = svg.querySelectorAll('.oc-mark-line');
    for (const group of lineGroups) {
      const markId = group.getAttribute('data-mark-id');
      expect(markId).not.toBeNull();
      expect(markId).toMatch(/^line-/);
    }
  });

  it('each line mark group has a data-series attribute', () => {
    const { svg } = renderSpec(lineSpec);
    const lineGroups = svg.querySelectorAll('.oc-mark-line');
    const seriesNames = new Set<string>();
    for (const group of lineGroups) {
      const series = group.getAttribute('data-series');
      expect(series).not.toBeNull();
      seriesNames.add(series!);
    }
    expect(seriesNames.has('US')).toBe(true);
    expect(seriesNames.has('UK')).toBe(true);
  });

  it('paths have stroke color and non-zero stroke width', () => {
    const { svg } = renderSpec(lineSpec);
    const paths = svg.querySelectorAll('.oc-mark-line path');
    for (const path of paths) {
      const stroke = path.getAttribute('stroke');
      expect(stroke).not.toBeNull();
      expect(stroke).not.toBe('none');
      const strokeWidth = Number(path.getAttribute('stroke-width'));
      expect(strokeWidth).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Bar chart marks
// ---------------------------------------------------------------------------

describe('bar chart SVG rendering', () => {
  it('renders a shape element for each data point', () => {
    const { svg } = renderSpec(barSpec);
    // Value-end rounding means the shape is a <path>, not a <rect>.
    const shapes = svg.querySelectorAll('.oc-mark-rect :is(rect, path)');
    // barSpec has 3 data points
    expect(shapes.length).toBe(3);
  });

  it('rect marks have width and height > 0', () => {
    const { svg } = renderSpec(barSpec);
    for (const geom of rectMarkGeometries(svg)) {
      expect(geom.width).toBeGreaterThan(0);
      expect(geom.height).toBeGreaterThan(0);
    }
  });

  it('rect marks have data-mark-id attributes', () => {
    const { svg } = renderSpec(barSpec);
    const markGroups = svg.querySelectorAll('.oc-mark-rect');
    for (const group of markGroups) {
      const markId = group.getAttribute('data-mark-id');
      expect(markId).not.toBeNull();
      expect(markId).toMatch(/^rect-/);
    }
  });

  it('bar marks are oriented horizontally (width varies, y is categorical)', () => {
    const { svg, layout } = renderSpec(barSpec);
    const rects = layout.marks.flatMap((m) => (m.type === 'rect' ? [m] : []));
    const geoms = rectMarkGeometries(svg);
    expect(rects.map((m) => [m.key, m.orient])).toEqual([
      ['|A', 'horizontal'],
      ['|B', 'horizontal'],
      ['|C', 'horizontal'],
    ]);
    // A, B and C carry 10, 30 and 20: the widths follow the values from one
    // shared x, and the rows stack down the category axis at one band height.
    expect(geoms.map((g) => g.width)).toEqual(rects.map((m) => m.width));
    expect(geoms[1].width / geoms[0].width).toBeCloseTo(3, 6);
    expect(geoms[2].width / geoms[0].width).toBeCloseTo(2, 6);
    expect(new Set(geoms.map((g) => g.x)).size).toBe(1);
    for (const g of geoms) expect(g.height).toBeCloseTo(rects[0].height, 6);
    expect(geoms[0].y).toBeLessThan(geoms[1].y);
    expect(geoms[1].y).toBeLessThan(geoms[2].y);
  });
});

// ---------------------------------------------------------------------------
// Column chart marks
// ---------------------------------------------------------------------------

describe('column chart SVG rendering', () => {
  it('renders a shape element per column, oriented vertically', () => {
    const { svg } = renderSpec(columnSpec);
    const shapes = svg.querySelectorAll('.oc-mark-rect :is(rect, path)');
    expect(shapes.length).toBe(3);
  });

  it('column marks have varying heights (vertical orientation)', () => {
    const { svg } = renderSpec(columnSpec);
    const heights = rectMarkGeometries(svg).map((g) => g.height);
    // Different revenue values should produce different heights
    const uniqueHeights = new Set(heights);
    expect(uniqueHeights.size).toBeGreaterThan(1);
    // All heights should be positive
    for (const h of heights) {
      expect(h).toBeGreaterThan(0);
    }
  });

  it('column marks have positive width', () => {
    const { svg, layout } = renderSpec(columnSpec);
    const rects = layout.marks.flatMap((m) => (m.type === 'rect' ? [m] : []));
    const geoms = rectMarkGeometries(svg);
    expect(geoms).toHaveLength(3);
    // Every column shares the positive band width; Q1..Q3 rise as 100, 200, 150.
    expect(rects[0].width).toBeGreaterThan(0);
    for (const g of geoms) expect(g.width).toBeCloseTo(rects[0].width, 6);
    expect(geoms[1].height / geoms[0].height).toBeCloseTo(2, 6);
    expect(geoms[2].height / geoms[0].height).toBeCloseTo(1.5, 6);
  });
});

// ---------------------------------------------------------------------------
// Scatter chart marks
// ---------------------------------------------------------------------------

describe('scatter chart SVG rendering', () => {
  it('renders <circle> elements for each data point', () => {
    const { svg } = renderSpec(scatterSpec);
    const circles = svg.querySelectorAll('.oc-mark-point');
    // scatterSpec has 4 data points
    expect(circles.length).toBe(4);
  });

  it('circles have valid cx, cy, and r attributes', () => {
    const { svg } = renderSpec(scatterSpec);
    const circles = svg.querySelectorAll('.oc-mark-point');
    for (const circle of circles) {
      const cx = Number(circle.getAttribute('cx'));
      const cy = Number(circle.getAttribute('cy'));
      const r = Number(circle.getAttribute('r'));
      expect(cx).toBeTypeOf('number');
      expect(cy).toBeTypeOf('number');
      expect(r).toBeGreaterThan(0);
      // cx and cy should be within the SVG dimensions
      expect(cx).toBeGreaterThanOrEqual(0);
      expect(cy).toBeGreaterThanOrEqual(0);
    }
  });

  it('scatter marks have data-mark-id attributes', () => {
    const { svg } = renderSpec(scatterSpec);
    const circles = svg.querySelectorAll('.oc-mark-point');
    for (const circle of circles) {
      const markId = circle.getAttribute('data-mark-id');
      expect(markId).not.toBeNull();
      expect(markId).toMatch(/^point-/);
    }
  });
});

// ---------------------------------------------------------------------------
// Pie chart marks
// ---------------------------------------------------------------------------

describe('pie chart SVG rendering', () => {
  it('renders <path> arc segments for each slice', () => {
    const { svg } = renderSpec(pieSpec);
    const arcGroups = svg.querySelectorAll('.oc-mark-arc');
    // pieSpec has 3 categories
    expect(arcGroups.length).toBe(3);
  });

  it('arc paths have valid d attribute with arc commands', () => {
    const { svg } = renderSpec(pieSpec);
    const paths = svg.querySelectorAll('.oc-mark-arc path');
    for (const path of paths) {
      const d = path.getAttribute('d');
      expect(d).not.toBeNull();
      // Arc paths should contain A (arc) commands
      expect(d).toMatch(/[AaLl]/);
      expect(d!.length).toBeGreaterThan(5);
    }
  });

  it('arc groups are translated to the pie center', () => {
    const { svg } = renderSpec(pieSpec);
    const arcGroups = svg.querySelectorAll('.oc-mark-arc');
    for (const group of arcGroups) {
      const transform = group.getAttribute('transform');
      expect(transform).not.toBeNull();
      expect(transform).toMatch(/translate\(\d+/);
    }
  });

  it('arc marks have fill colors', () => {
    const { svg } = renderSpec(pieSpec);
    const paths = svg.querySelectorAll('.oc-mark-arc path');
    for (const path of paths) {
      const fill = path.getAttribute('fill');
      expect(fill).not.toBeNull();
      expect(fill).not.toBe('none');
    }
  });
});

// ---------------------------------------------------------------------------
// Multi-series: correct grouping and distinct colors
// ---------------------------------------------------------------------------

describe('multi-series rendering', () => {
  it('multi-series line chart has distinct stroke colors per series', () => {
    const { svg } = renderSpec(lineSpec);
    const paths = svg.querySelectorAll('.oc-mark-line path');
    const strokes = new Set<string>();
    for (const path of paths) {
      const stroke = path.getAttribute('stroke');
      if (stroke) strokes.add(stroke);
    }
    // US and UK should have different colors
    expect(strokes.size).toBe(2);
  });

  it('multi-series scatter chart has distinct fill colors per group', () => {
    const { svg } = renderSpec(scatterSpec);
    const circles = svg.querySelectorAll('.oc-mark-point');
    const fills = new Set<string>();
    for (const circle of circles) {
      const fill = circle.getAttribute('fill');
      if (fill) fills.add(fill);
    }
    // group A and B should have different fill colors
    expect(fills.size).toBe(2);
  });

  it('multi-series bar chart renders data-series attributes on rect marks', () => {
    const { svg } = renderSpec(multiSeriesBarSpec);
    // Every bar names its group; the A and B rows each hold an X and a Y bar.
    const series = [...svg.querySelectorAll('.oc-mark-rect')].map((mark) =>
      mark.getAttribute('data-series'),
    );
    expect(series).toEqual(['X', 'Y', 'X', 'Y']);
  });
});

// ---------------------------------------------------------------------------
// Inline snapshot for a critical mark element
// ---------------------------------------------------------------------------

describe('targeted mark snapshots', () => {
  it('line mark group has expected structure', () => {
    const { svg } = renderSpec(singleSeriesLineSpec);
    const lineGroup = svg.querySelector('.oc-mark-line');
    expect(lineGroup).not.toBeNull();
    expect(lineGroup!.getAttribute('class')).toBe('oc-mark oc-mark-line');
    expect(lineGroup!.getAttribute('data-mark-id')).toMatch(/^line-/);

    const path = lineGroup!.querySelector('path');
    expect(path).not.toBeNull();
    expect(path!.getAttribute('fill')).toBe('none');
    expect(path!.getAttribute('stroke')).not.toBeNull();
    expect(Number(path!.getAttribute('stroke-width'))).toBeGreaterThan(0);
    expect(path!.getAttribute('d')).toMatch(/^M/);
  });

  it('rect mark group has expected structure', () => {
    const { svg } = renderSpec(barSpec);
    const rectGroup = svg.querySelector('.oc-mark-rect');
    expect(rectGroup).not.toBeNull();
    expect(rectGroup!.getAttribute('class')).toBe('oc-mark oc-mark-rect');
    expect(rectGroup!.getAttribute('data-mark-id')).toMatch(/^rect-/);

    const shape = rectMarkShape(rectGroup);
    expect(shape).not.toBeNull();
    const geom = rectMarkGeometry(rectGroup)!;
    expect(geom.width).toBeGreaterThan(0);
    expect(geom.height).toBeGreaterThan(0);
    expect(shape!.getAttribute('fill')).not.toBeNull();
  });

  it('point mark has expected attributes', () => {
    const { svg } = renderSpec(scatterSpec);
    const point = svg.querySelector('.oc-mark-point');
    expect(point).not.toBeNull();
    expect(point!.tagName.toLowerCase()).toBe('circle');
    expect(point!.getAttribute('class')).toBe('oc-mark oc-mark-point');
    expect(point!.getAttribute('data-mark-id')).toMatch(/^point-/);
    expect(Number(point!.getAttribute('r'))).toBeGreaterThan(0);
    expect(point!.getAttribute('fill')).not.toBeNull();
  });

  it('arc mark group has expected structure', () => {
    const { svg } = renderSpec(pieSpec);
    const arcGroup = svg.querySelector('.oc-mark-arc');
    expect(arcGroup).not.toBeNull();
    expect(arcGroup!.getAttribute('class')).toBe('oc-mark oc-mark-arc');
    expect(arcGroup!.getAttribute('data-mark-id')).toMatch(/^arc-/);
    expect(arcGroup!.getAttribute('transform')).toMatch(/translate\(/);

    const path = arcGroup!.querySelector('path');
    expect(path).not.toBeNull();
    expect(path!.getAttribute('fill')).not.toBeNull();
    expect(path!.getAttribute('d')).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Dual-axis (y2) mark rendering
// ---------------------------------------------------------------------------

describe('dual-axis mark rendering', () => {
  // Every pre-existing dual-axis assertion stops at engine layout (axes.y2
  // exists, title on the right). This one follows the pixels into the DOM: the
  // y2-scaled line must be RENDERED at the right-hand scale's positions, not
  // the left's.
  it("renders a yScale: 'y2' line at the right-hand scale's pixel positions", () => {
    const spec = {
      resolve: { scale: { y: 'independent' as const } },
      layer: [
        {
          mark: 'bar' as const,
          data: [
            { year: '2025', revenue: 10_000_000 },
            { year: '2026', revenue: 15_000_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'revenue', type: 'quantitative' as const },
          },
        },
        {
          mark: 'line' as const,
          data: [
            { year: '2025', enrollment: 30_000 },
            { year: '2026', enrollment: 40_000 },
          ],
          encoding: {
            x: { field: 'year', type: 'ordinal' as const },
            y: { field: 'enrollment', type: 'quantitative' as const },
          },
        },
      ],
    };

    const container = createContainer(600, 400);
    const layout = compileLayer(spec, COMPILE_OPTS);
    const svg = renderChartSVG(layout, container);

    const lineMark = layout.marks.find(
      (m): m is Extract<typeof m, { type: 'line' }> => m.type === 'line',
    );
    expect(lineMark).toBeDefined();
    expect(lineMark!.yScale).toBe('y2');

    // The rendered path starts at the layout's first point (the engine's y2
    // pixel position), proving the renderer did not re-derive geometry.
    const path = svg.querySelector('.oc-mark-line path') as SVGPathElement;
    expect(path).toBeTruthy();
    const d = path.getAttribute('d') ?? '';
    const nums = d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const [renderedX, renderedY] = nums;
    expect(renderedX).toBeCloseTo(lineMark!.points[0].x, 3);
    expect(renderedY).toBeCloseTo(lineMark!.points[0].y, 3);

    // And that position is the RIGHT scale's, not the left's: map the same
    // data value (30,000) through the left y-axis via linear interpolation of
    // its tick positions. On the revenue scale (domain to ~15M), 30k sits at
    // the very bottom; on the enrollment scale it sits mid-chart.
    const yTicks = layout.axes.y!.ticks;
    const [t0, t1] = [yTicks[0], yTicks[yTicks.length - 1]];
    const leftY =
      (t0.position as number) +
      ((30_000 - Number(t0.value)) / (Number(t1.value) - Number(t0.value))) *
        ((t1.position as number) - (t0.position as number));
    expect(Math.abs(renderedY - leftY)).toBeGreaterThan(20);
  });
});
