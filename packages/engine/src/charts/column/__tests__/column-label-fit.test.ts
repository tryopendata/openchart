/** Centered, formatted values above simple columns. */

import type { ChartSpec, MeasureTextFn, RectMark } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../../compile';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const values = [353, 275, 303, 175, 272, 206, 114, 142, 254, 12, 227, 256];
const columns: ChartSpec = {
  mark: 'bar',
  data: months.map((month, index) => ({ month, jobs: values[index] })),
  encoding: {
    x: { field: 'month', type: 'nominal' },
    y: { field: 'jobs', type: 'quantitative', scale: { domain: [0, 400] } },
  },
  labels: { density: 'all', format: '.0f' },
};
const measureText: MeasureTextFn = (text, size, weight, family, variant) => ({
  width:
    weight === 600 && family === 'Georgia' && variant === 'tabular-nums'
      ? text.length * size * 0.65
      : text.length * size * 0.45,
  height: size * 1.2,
});

it('keeps every month on its baseline and clears the nearest centered value before enlarging', () => {
  for (const width of [320, 330, 360, 680])
    for (const axisTick of [12, 13, 14])
      for (const darkMode of [false, true]) {
        const layout = compileChart(columns, {
          width,
          height: 420,
          measureText,
          darkMode,
          theme: { fonts: { family: 'Georgia', sizes: { axisTick } } },
        });
        const marks = layout.marks as RectMark[];
        expect(marks.map((m) => m.label?.text)).toEqual(values.map(String));
        const size = width === 680 ? 13 : 10;
        for (const mark of marks) {
          expect(mark.label).toMatchObject({
            visible: true,
            style: {
              fontSize: size,
              fontWeight: 600,
              textAnchor: 'middle',
              fontVariant: 'tabular-nums',
            },
          });
          expect(mark.label!.x).toBeCloseTo(mark.x + mark.width / 2);
          expect(mark.label!.y).toBeCloseTo(mark.y - 8 - size * 0.4);
        }
      }
});

it('keeps units and explicit choices when one formatted value is too wide to enlarge', () => {
  const options = { width: 680, height: 420, measureText, theme: { fonts: { family: 'Georgia' } } };
  for (const [labels, size] of [
    [{ suffix: ' kg' }, 10],
    [{ fontSize: 11 }, 11],
    [{ placement: 'outside' }, 10],
    [{ placement: 'inside' }, 10],
  ] as const) {
    const layout = compileChart({ ...columns, labels: { ...columns.labels, ...labels } }, options);
    const marks = layout.marks as RectMark[];
    expect(marks.map((m) => [m.label?.text, m.label?.style.fontSize])).toEqual(
      values.map((v) => [String(v) + ('suffix' in labels ? labels.suffix : ''), size]),
    );
    expect(marks[0].label!.y > marks[0].y).toBe(
      'placement' in labels && labels.placement === 'inside',
    );
  }
});

it('leaves two pixels between interior labels even when the outer values are narrow', () => {
  const spec = {
    ...columns,
    data: months.map((month, i) => ({ month, jobs: i === 4 || i === 5 ? 235 : 0 })),
  };
  const options = { width: 680, height: 420 };
  const base = compileChart(spec, options).marks as RectMark[];
  const spacing = base[1].x - base[0].x;
  for (const gap of [1.9, 2.1]) {
    const layout = compileChart(spec, {
      ...options,
      measureText: (text, size, weight) => ({
        width:
          weight === 600 && text === '235'
            ? ((spacing - gap) * size) / 13
            : estimateTextWidth(text, size, weight),
        height: size * 1.2,
      }),
    });
    const marks = layout.marks as RectMark[];
    expect(marks.map((m) => [m.label?.text, m.label?.style.fontSize, m.label?.visible])).toEqual(
      spec.data.map((row) => [String(row.jobs), gap < 2 ? 10 : 13, true]),
    );
  }
});

it('keeps negative changes below their marks and out of the axis when promoting', () => {
  for (const min of [-100, -50]) {
    const signed = {
      ...columns,
      data: [
        { month: 'Jan', jobs: -50 },
        { month: 'Feb', jobs: 0 },
        { month: 'Mar', jobs: 30 },
      ],
      encoding: {
        ...columns.encoding,
        y: { ...columns.encoding.y, scale: { domain: [min, 100] } },
      },
      labels: { ...columns.labels, format: '+.0f', suffix: ' pp' },
    };
    const marks = compileChart(signed, { width: 680, height: 420 }).marks as RectMark[];
    const size = min === -100 ? 13 : 10;
    expect(marks.map((m) => [m.label?.text, m.label?.style.fontSize])).toEqual(
      ['−50 pp', '+0 pp', '+30 pp'].map((text) => [text, size]),
    );
    expect(marks[0].label!.y).toBeCloseTo(marks[0].y + marks[0].height + 8 + size * 0.8);
  }
});

it('checks space above the tallest column from the plot edge below the title', () => {
  for (const maximum of [353, 400]) {
    const spec = {
      ...columns,
      chrome: { title: 'Monthly change in jobs' },
      data: columns.data.map((row, i) => (i ? row : { ...row, jobs: maximum })),
    };
    const layout = compileChart(spec, { width: 680, height: 420, measureText });
    const marks = layout.marks as RectMark[];
    expect(marks.map((m) => [m.label?.text, m.label?.style.fontSize, m.label?.visible])).toEqual(
      spec.data.map((row) => [String(row.jobs), maximum === 400 ? 10 : 13, true]),
    );
  }
});
