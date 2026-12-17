import type { ChartLayout, ChartSpec, RectMark } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';

function bars(categories = ['Eng', 'Prod', 'Sup']): ChartSpec {
  return {
    mark: 'bar',
    data: categories.map((category, i) => ({ category, value: [142, 118, 44][i] })),
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'category', type: 'nominal', sort: '-x' },
    },
  };
}

function rects(layout: Pick<ChartLayout, 'marks'>): RectMark[] {
  return layout.marks.filter((mark) => mark.type === 'rect').sort((a, b) => a.y - b.y);
}

describe.each([330, 360, 680])('categorical y at %ipx', (width) => {
  describe.each([12, 14])('axisTick %i', (axisTick) => {
    const options = { width, height: 300, theme: { fonts: { sizes: { axisTick } } } };
    it('ranks bars, ticks and inversion anchors from top to bottom', () => {
      const layout = compileChart(bars(), options);
      expect(rects(layout).map((mark) => mark.data.category)).toEqual(['Eng', 'Prod', 'Sup']);
      expect(
        [...layout.axes.y!.ticks].sort((a, b) => a.position - b.position).map((t) => t.value),
      ).toEqual(['Eng', 'Prod', 'Sup']);
      expect(layout.yInvert?.domain).toEqual(['Eng', 'Prod', 'Sup']);
      expect(layout.yInvert?.positions).toEqual(
        [...layout.yInvert!.positions!].sort((a, b) => a - b),
      );
    });

    it('keeps data order by default and composes with reverse', () => {
      const spec = bars(['C', 'A', 'B']);
      delete spec.encoding.y!.sort;
      expect(rects(compileChart(spec, options)).map((m) => m.data.category)).toEqual([
        'C',
        'A',
        'B',
      ]);
      spec.encoding.y!.scale = { reverse: true };
      expect(rects(compileChart(spec, options)).map((m) => m.data.category)).toEqual([
        'B',
        'A',
        'C',
      ]);
    });

    it.each(['rect', 'point', 'circle'] as const)('%s draws the first row highest', (mark) => {
      const layout = compileChart(
        {
          mark,
          data: ['r1', 'r2', 'r3'].map((row) => ({ row, column: 'a', value: 1 })),
          encoding: {
            x:
              mark === 'rect'
                ? { field: 'column', type: 'nominal' }
                : { field: 'value', type: 'quantitative' },
            y: { field: 'row', type: 'nominal' },
          },
        },
        options,
      );
      const ordered = layout.marks
        .filter((m) => m.type === 'rect' || m.type === 'point')
        .filter((m) => (mark === 'rect' ? m.type === 'rect' : m.type === 'point'))
        .sort((a, b) => (a.type === 'rect' ? a.y : a.cy) - (b.type === 'rect' ? b.y : b.cy));
      expect(ordered.map((m) => m.data.row)).toEqual(['r1', 'r2', 'r3']);
    });

    it.each([
      null,
      'zero',
    ] as const)('orders categories with stack %s and preserves segment order', (stack) => {
      const spec = bars(['A', 'B']);
      spec.data = ['A', 'B'].flatMap((category) =>
        ['g1', 'g2'].map((group, i) => ({ category, group, value: 10 + i })),
      );
      spec.encoding.x!.stack = stack;
      spec.encoding.y!.sort = ['A', 'B'];
      spec.encoding.color = { field: 'group', type: 'nominal' };
      const marks = rects(compileChart(spec, options));
      expect(marks.map((m) => m.data.category)).toEqual(['A', 'A', 'B', 'B']);
      for (const category of ['A', 'B']) {
        const pair = marks.filter((m) => m.data.category === category);
        pair.sort((a, b) => (stack === null ? a.y - b.y : a.x - b.x));
        expect(pair.map((m) => m.data.group)).toEqual(['g1', 'g2']);
      }
    });

    it('draws mirror age bands oldest first and continuous columns upward', () => {
      const spec = bars(['20+', '10-19', '0-9']);
      spec.mark = { type: 'bar', mirror: true };
      spec.data = spec.data.flatMap((row) => ['M', 'F'].map((sex) => ({ ...row, sex })));
      spec.encoding.color = { field: 'sex', type: 'nominal' };
      spec.encoding.y!.sort = ['20+', '10-19', '0-9'];
      expect(rects(compileChart(spec, options))[0].data.category).toBe('20+');
      const column = bars(['big', 'small']);
      column.encoding = {
        x: { field: 'category', type: 'nominal' },
        y: { field: 'value', type: 'quantitative' },
      };
      expect(rects(compileChart(column, options))[0].data.category).toBe('big');
    });

    it('orders each facet independently', () => {
      const spec = bars(['A', 'B']);
      spec.data = spec.data.flatMap((row) => ['one', 'two'].map((panel) => ({ ...row, panel })));
      spec.encoding.facet = { field: 'panel', type: 'nominal' };
      const layout = compileChart(spec, options);
      expect(layout.facet?.panels).toHaveLength(2);
      expect(layout.facet!.panels).toHaveLength(2);
      for (const panel of layout.facet!.panels) {
        expect(rects(panel).map((m) => m.data.category)).toEqual(['A', 'B']);
      }
    });

    it('spans whole named bands in either anchor order or just their centers', () => {
      const spec = bars(['A', 'B', 'C']);
      const rectangles = ([y1, y2]: string[], extendToEdges = true) => {
        const layout = compileChart(
          { ...spec, annotations: [{ type: 'range', y1, y2, extendToEdges }] },
          options,
        );
        return { band: layout.annotations[0].rect!, marks: rects(layout) };
      };
      const { band, marks } = rectangles(['A', 'B']);
      expect(band.y).toBeCloseTo(marks[0].y);
      expect(band.y + band.height).toBeCloseTo(marks[1].y + marks[1].height);
      expect(rectangles(['B', 'A']).band).toEqual(band);
      const centers = rectangles(['A', 'B'], false).band;
      expect(centers.y).toBeCloseTo(marks[0].y + marks[0].height / 2);
      expect(centers.y + centers.height).toBeCloseTo(marks[1].y + marks[1].height / 2);
    });
  });
});
