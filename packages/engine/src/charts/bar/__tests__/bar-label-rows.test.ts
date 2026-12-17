import {
  type ChartLayout,
  computeLabelBounds,
  detectCollision,
  type RectMark,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';

// Item 0..13 with values 10, 17, ... 101. At 160px every row is thinner than its label.
const rising = Array.from({ length: 14 }, (_, i) => 10 + 7 * i);
const spec = (values: number[], labels?: Record<string, unknown>) => ({
  mark: 'bar',
  data: values.map((value, i) => ({ category: `Item ${i}`, value })),
  encoding: {
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'category', type: 'nominal' },
  },
  ...(labels ? { labels } : {}),
});

// Values render with a true minus sign.
const text = (value: number) => String(value).replace('-', '\u2212');
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * Where each value is drawn, from its text box (the anchor and style the SVG text receives)
 * against its own bar: `past` 6px beyond the bar's outer end, `end` 6px inside it, `hidden`
 * when it is not drawn. Anything else fails.
 */
function placements(layout: ChartLayout, values: number[], right: number) {
  const { area } = layout;
  const marks = layout.marks.filter((mark): mark is RectMark => mark.type === 'rect');
  // Data, labels and tooltips survive for every row, visible or not.
  expect(marks.map((mark) => [mark.data.category, mark.label?.text, mark.aria.label])).toEqual(
    values.map((value, i) => [`Item ${i}`, text(value), `Item ${i}: ${text(value)}`]),
  );
  expect([...layout.tooltipDescriptors.values()].map((tip) => tip.fields[0].value)).toEqual(
    values.map(text),
  );
  // Visible values never share ink: their em boxes, centred on their rows, stay apart.
  const glyphs = (mark: RectMark) => {
    const label = mark.label!;
    const bounds = computeLabelBounds(label);
    const size = label.style.fontSize;
    return { ...bounds, y: label.y - size / 2, height: size };
  };
  const visible = marks.filter((mark) => mark.label?.visible);
  for (const [i, mark] of visible.entries())
    for (const other of visible.slice(i + 1))
      expect(detectCollision(glyphs(mark), glyphs(other)), `${mark.key} / ${other.key}`).toBe(
        false,
      );
  return marks.map((mark, i) => {
    const label = mark.label!;
    if (!label.visible) return [label.text, 'hidden'];
    // Centred on its own bar, inside the plot vertically and the chart's value space across.
    expect(label.connector).toBeUndefined();
    expect(label.y).toBeCloseTo(mark.y + mark.height / 2, 6);
    expect(label.y).toBeGreaterThan(area.y);
    expect(label.y).toBeLessThan(area.y + area.height);
    const { x, width } = computeLabelBounds(label);
    expect(x).toBeGreaterThanOrEqual(area.x - 1e-6);
    expect(x + width).toBeLessThanOrEqual(right + 1e-6);
    const [start, end] = [mark.x, mark.x + mark.width];
    const negative = values[i] < 0;
    if (negative ? near(x + width, start - 6) : near(x, end + 6)) return [label.text, 'past'];
    if (negative ? near(x, start + 6) : near(x + width, end - 6)) return [label.text, 'end'];
    return [label.text, `stray at ${x}`];
  });
}

const plotRight = (layout: ChartLayout) => layout.area.x + layout.area.width;

describe('crowded horizontal bar values stay on their rows or hide', () => {
  for (const axisTick of [12, 14])
    for (const width of [330, 360, 680])
      it(`keeps each value on its bar inside the plot at ${width}px, ${axisTick}px ticks`, () => {
        const layout = compileChart(spec(rising), {
          width,
          height: 160,
          theme: { fonts: { sizes: { axisTick } } },
        });
        // At phone widths 17 meets 10's outside value and 101 meets 94's value on their rows,
        // so each hides; at 680px the bar ends are far enough apart for every value.
        const hidden = width < 680 ? ['17', '101'] : [];
        expect(placements(layout, rising, plotRight(layout))).toEqual(
          rising.map((value, i) => [
            String(value),
            hidden.includes(String(value)) ? 'hidden' : i === 0 && width < 680 ? 'past' : 'end',
          ]),
        );
      });

  it('hides every other crowded negative value on its own row', () => {
    const falling = rising.map((value) => -value);
    const layout = compileChart(spec(falling), { width: 330, height: 160 });
    // Bars grow left from zero and each value sits 6px inside its bar's left end. The ends
    // step about 15px, so each value meets its neighbour's and every other one hides.
    expect(placements(layout, falling, plotRight(layout))).toEqual(
      falling.map((value, i) => [text(value), i % 2 === 1 ? 'hidden' : i === 0 ? 'past' : 'end']),
    );
  });

  for (const [height, kept] of [
    [210, 'every other'],
    [230, 'every'],
  ] as const)
    it(`keeps ${kept} outside value when rows sit ${height === 210 ? 'under' : 'over'} a font size apart`, () => {
      // Equal values put every outside value in one column past the bar ends. At 210px rows
      // are 10.7px apart, so 11px text touches its neighbours' but clears the rows two away;
      // at 230px they are 12.3px apart and only the line boxes' leading would overlap.
      const equal = Array.from({ length: 10 }, () => 50);
      const layout = compileChart(spec(equal, { placement: 'outside' }), { width: 330, height });
      expect(placements(layout, equal, layout.dimensions.width)).toEqual(
        equal.map((_, i) => ['50', height === 230 || i % 2 === 0 ? 'past' : 'hidden']),
      );
    });

  it('places every value at its own bar end when the rows have room', () => {
    for (const width of [330, 680]) {
      const layout = compileChart(spec(rising, { placement: 'adaptive' }), { width, height: 480 });
      // At 330px the first two bars are 23.51 and 39.97px wide, just under the 40px cutoff.
      const outside = width === 330 ? 2 : 0;
      expect(placements(layout, rising, plotRight(layout))).toEqual(
        rising.map((value, i) => [String(value), i < outside ? 'past' : 'end']),
      );
    }
  });
});
