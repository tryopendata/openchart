/** Reference lines and ranges on y, in a figure whose top x axis sits right above the plot. */
import {
  type Annotation,
  type ChartLayout,
  detectCollision,
  type Rect,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compile, PRICE, q, SPEED, twoMeasures } from './independent-x.test-support';

const LABEL = 'Goal of sixty, right at top';
const data = [
  { speed: 4, price: 200, score: 10 },
  { speed: 5, price: 400, score: 40 },
  { speed: 7, price: 300, score: 55 },
];
const sweep = [12, 14].flatMap((axisTick) =>
  [330, 360, 680].map((width) => [axisTick, width] as const),
);
const draw = (annotation: object, [axisTick, width]: readonly [number, number] = [13, 680]) =>
  compile(
    twoMeasures({
      data,
      theme: { fonts: { sizes: { axisTick } } },
      encoding: { y: q('score', { scale: { domain: [0, 60] } }) },
      layer: [
        { mark: 'line', encoding: { x: SPEED } },
        { mark: 'line', encoding: { x: PRICE } },
      ],
      annotations: [annotation as Annotation],
    }),
    { width },
  );
/** Whether a box lies between the top and bottom edges of the plot. */
const inside = ({ area }: ChartLayout, box?: Rect) =>
  !!box && box.y >= area.y - 0.01 && box.y + box.height <= area.y + area.height + 0.01;

describe('y annotations under a top x axis', () => {
  const line = { type: 'refline', y: 60, label: LABEL };
  const range = { type: 'range', y1: 50, y2: 70, label: LABEL };
  const labels: [string, object][] = [
    ['a line', line],
    ['a line just under the top', { ...line, y: 58 }],
    ['a line labelled at its start', { ...line, labelPlacement: 'start' }],
    ['a line labelled at its end', { ...line, labelPlacement: 'end' }],
    ['a line labelled outside', { ...line, labelPlacement: 'outside' }],
    ['a line with an authored offset', { ...line, labelOffset: { dy: -30 } }],
    ['a range', range],
    ['a range with an authored offset', { ...range, labelOffset: { dy: -60 } }],
  ];
  it.each(
    labels.flatMap(([name, annotation]) =>
      sweep.map((size) => [name, ...size, annotation] as const),
    ),
  )('keeps the label of %s in the plot at axisTick %i, %i px', (_name, size, width, annotation) => {
    const layout = draw(annotation, [size, width]);
    const [drawn] = layout.annotations;
    expect(drawn.label?.text).toBe(LABEL);
    expect(inside(layout, drawn.bounds)).toBe(true);
  });

  it('sets a label under the line it would otherwise cross', () => {
    for (const extra of [{}, { labelOffset: { dy: -30 } }]) {
      const { area, annotations } = draw({ ...line, ...extra });
      expect(annotations[0].line?.start.y).toBeCloseTo(area.y, 6);
      expect(annotations[0].bounds!.y).toBeGreaterThan(area.y);
    }
  });

  it('finds a place under the line that clears the marks', () => {
    // The last point sits right below the line, where the label would otherwise go.
    const { annotations, marks } = compile(
      twoMeasures({
        data: [...data, { speed: 6.9, price: 390, score: 57 }],
        encoding: { y: q('score', { scale: { domain: [0, 60] } }) },
        annotations: [line] as Annotation[],
      }),
    );
    const { x, y, width, height } = annotations[0].bounds!;
    const covered = marks.filter(
      (mark) =>
        mark.type === 'point' &&
        mark.key?.startsWith('layer:0:') &&
        mark.cx > x &&
        mark.cx < x + width &&
        mark.cy > y &&
        mark.cy < y + height,
    );
    expect(covered).toEqual([]);
  });

  it.each(
    sweep,
  )('keeps a line label off the label of a range at axisTick %i, %i px', (axisTick, width) => {
    const band = { ...range, label: 'Target band' };
    for (const annotations of [
      [line, band],
      [band, line],
    ]) {
      const layout = compile(
        twoMeasures({
          data,
          theme: { fonts: { sizes: { axisTick } } },
          encoding: { y: q('score', { scale: { domain: [0, 60] } }) },
          annotations: annotations as Annotation[],
        }),
        { width },
      );
      const [a, b] = layout.annotations.map(({ bounds }) => bounds!);
      expect(detectCollision(a, b)).toBe(false);
      expect([inside(layout, a), inside(layout, b)]).toEqual([true, true]);
    }
  });

  it('counts an authored offset from the place the label has inside the plot', () => {
    const top = (dy: number) => draw({ ...line, labelOffset: { dy } }).annotations[0].bounds!.y;
    expect([10, 40].map((dy) => top(dy) - top(0))).toEqual([
      expect.closeTo(10, 6),
      expect.closeTo(40, 6),
    ]);
  });

  it('trims a range to the plot, and its label hangs from the visible edge', () => {
    const layout = draw(range);
    const { area, annotations } = layout;
    const [{ rect, bounds }] = annotations;
    expect(rect).toEqual({
      x: expect.closeTo(area.x, 6),
      width: expect.closeTo(area.width, 6),
      y: expect.closeTo(area.y, 6),
      height: expect.closeTo(area.height / 6, 6),
    });
    const whole = draw({ ...range, y2: 60 }).annotations[0];
    expect(bounds!.y).toBeCloseTo(whole.bounds!.y, 6);
    const low = draw({ ...range, y1: -20, y2: 10 }).annotations[0].rect!;
    expect(low.y + low.height).toBeCloseTo(area.y + area.height, 6);
  });

  it.each([
    ['a line above the domain', { ...line, y: 90 }],
    ['a line below the domain', { ...line, y: -10 }],
    ['a range past the domain', { ...range, y1: 70, y2: 90 }],
  ])('leaves out %s and reports it as unplaced', (_name, annotation) => {
    const { annotations, unplacedAnnotations } = draw(annotation);
    expect([annotations, unplacedAnnotations]).toEqual([[], [0]]);
  });

  it('does not trim a range on a figure with one x axis, and leaves out a line past the domain', () => {
    const { area, annotations, unplacedAnnotations } = compile(
      twoMeasures({
        data,
        resolve: undefined,
        encoding: { x: q('speed'), y: q('score', { scale: { domain: [0, 60] } }) },
        layer: [{ mark: 'line' }, { mark: 'point' }],
        annotations: [{ ...range }, { ...line, y: 90 }] as Annotation[],
      }),
    );
    expect(annotations.map(({ type }) => type)).toEqual(['range']);
    expect(unplacedAnnotations).toEqual([1]);
    expect(annotations[0].rect!.y).toBeCloseTo(area.y - area.height / 6, 6);
  });
});
