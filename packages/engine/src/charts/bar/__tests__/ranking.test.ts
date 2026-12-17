/** Public geometry and ink of automatic ranking labels. */
import type { ChartSpec, MeasureTextFn, RectMark } from '@opendata-ai/openchart-core';
import { contrastRatio, estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../../compile';

const ranking: ChartSpec = {
  mark: 'bar',
  data: [
    { region: 'Österreich', total: 100 },
    { region: 'Česko', total: 1 },
    { region: '日本', total: 0 },
  ],
  encoding: {
    x: { field: 'total', type: 'quantitative' },
    y: { field: 'region', type: 'nominal' },
  },
  labels: { density: 'all', format: '.0f', prefix: '$', suffix: 'k' },
};

const formatted = ['$100k', '$1k', '$0k'];
const measureText: MeasureTextFn = (text, size, weight, family, variant) => ({
  width:
    text.startsWith('$') && weight === 600 && family === 'Georgia' && variant === 'tabular-nums'
      ? (text.length * size) / 2
      : text.length * size * 0.6,
  height: size * 1.2,
});

for (const darkMode of [false, true]) {
  it(`aligns formatted values on their own rows across tick sizes and widths, dark=${darkMode}`, () => {
    for (const width of [320, 330, 360, 680])
      for (const axisTick of [12, 13, 14]) {
        const options = {
          width,
          height: 400,
          darkMode,
          measureText,
          theme: { fonts: { family: 'Georgia', sizes: { axisTick } } },
        };
        const layout = compileChart(ranking, options);
        const adaptive = compileChart(
          { ...ranking, labels: { ...ranking.labels, placement: 'adaptive' } },
          options,
        );
        const marks = layout.marks as RectMark[];
        expect(layout.area).toEqual({ ...adaptive.area, width: adaptive.area.width - 47 });
        expect(layout.axes.y!.ticks.map((t) => t.label)).toEqual(['Österreich', 'Česko', '日本']);
        expect(marks.map((m) => m.label?.text)).toEqual(formatted);
        for (const mark of marks) {
          expect(mark.cornerRadius).toBe(0);
          expect(mark.x).toBe(layout.area.x);
          expect(mark.height).toBeCloseTo((layout.area.height / 3.25) * 0.75);
          expect(mark.label).toMatchObject({
            visible: true,
            style: {
              fontSize: 14,
              fontWeight: 600,
              fontVariant: 'tabular-nums',
              textAnchor: 'end',
              dominantBaseline: 'central',
            },
          });
          expect(mark.label!.x).toBeCloseTo(layout.area.x + layout.area.width + 47);
          expect(mark.label!.y).toBeCloseTo(mark.y + mark.height / 2);
          expect(
            contrastRatio(mark.label!.style.fill, layout.theme.colors.neutral.surface),
          ).toBeGreaterThanOrEqual(4.5);
        }
        expect(marks[0].width).toBeCloseTo(layout.area.width);
        expect(marks[2].width).toBe(1);
      }
  });
}

it('keeps authored size, radius and ink and measures the emitted text headlessly', () => {
  const spec = {
    ...ranking,
    mark: { type: 'bar', cornerRadius: 5 },
    labels: { ...ranking.labels, fontSize: 16, color: '#753381' },
  };
  const layout = compileChart(spec, { width: 680, height: 400 });
  const marks = layout.marks as RectMark[];
  expect(
    marks.map((m) => [m.cornerRadius, m.label?.style.fontSize, m.label?.style.fill, m.label?.text]),
  ).toEqual(formatted.map((text) => [5, 16, '#753381', text]));
  for (const mark of marks)
    expect(mark.label!.x - layout.area.x - layout.area.width).toBeCloseTo(
      12 + estimateTextWidth('$100k', 16, 600),
    );
});

it('keeps explicit placement, signed changes, hidden values and fixed right bounds out of automatic fitting', () => {
  const options = { width: 680, height: 400 };
  const variants = [
    { ...ranking, labels: { ...ranking.labels, placement: 'adaptive' } },
    { ...ranking, data: [...ranking.data, { region: 'Brasil', total: -5 }] },
    { ...ranking, frame: { right: 5 } },
  ];
  for (const spec of variants) {
    const layout = compileChart(spec, options);
    const control = compileChart(
      { ...spec, labels: { ...spec.labels, placement: 'adaptive' } },
      options,
    );
    expect(layout.area).toEqual(control.area);
    expect(layout.marks).toEqual(control.marks);
    expect((layout.marks[0] as RectMark).label?.style.fontSize).toBe(11);
  }
  const hidden = compileChart({ ...ranking, labels: { density: 'none' } }, options);
  expect((hidden.marks as RectMark[]).map((m) => [m.cornerRadius, m.label])).toEqual([
    [2, undefined],
    [2, undefined],
    [2, undefined],
  ]);
  const forced = compileChart(
    { ...ranking, labels: { ...ranking.labels, placement: 'column' } },
    options,
  );
  expect(
    (forced.marks as RectMark[]).map((m) => [
      m.cornerRadius,
      m.label?.style.fontSize,
      m.label?.style.textAnchor,
    ]),
  ).toEqual(formatted.map(() => [2, 11, 'end']));
});

it('retains both the 140px floor and 70% of the unreserved plot, including very wide suffixes', () => {
  for (const [width, reserve] of [
    [220, 45],
    [680, 180],
  ]) {
    const spec = {
      ...ranking,
      frame: { left: 22 },
      labels: { ...ranking.labels, suffix: ' million' },
    };
    const options = { width, height: 400 };
    const original = compileChart(
      { ...spec, labels: { ...spec.labels, placement: 'adaptive' } },
      options,
    );
    const available = original.area.width;
    const limit = available - Math.max(140, available * 0.7);
    expect(limit).toBeGreaterThan(reserve);
    for (const delta of [-0.1, 0.1]) {
      const layout = compileChart(spec, {
        ...options,
        measureText: (text, size) => ({
          width: text.startsWith('$') ? limit + delta - 12 : 15,
          height: size * 1.2,
        }),
      });
      expect(layout.area.width).toBeCloseTo(delta > 0 ? available : available - limit - delta);
      expect((layout.marks as RectMark[]).map((m) => m.label?.style.fontSize)).toEqual(
        Array(3).fill(delta > 0 ? 11 : 14),
      );
    }
  }
});

it('uses actual domain, padding and final plot height across the cramped transitions', () => {
  const spec = {
    ...ranking,
    encoding: {
      ...ranking.encoding,
      y: {
        ...ranking.encoding.y,
        scale: {
          paddingInner: 0.2,
          paddingOuter: 0.6,
          domain: ['Österreich', 'Česko', '日本', 'Extra', 'Extra 2'],
        },
      },
    },
  };
  for (const height of [99, 100, 150, 199, 200, 400]) {
    const layout = compileChart(spec, { width: 330, height });
    const marks = layout.marks as RectMark[];
    const step = marks[1].y - marks[0].y;
    expect(step).toBeCloseTo(layout.area.height / 6);
    expect(marks.map((m) => [m.label?.text, m.label?.style.fontSize])).toEqual(
      formatted.map((text) => [text, step >= 17.8 ? 14 : 11]),
    );
  }
});

it('fits clipped observations without reserving space for an excluded extreme', () => {
  const spec = {
    ...ranking,
    data: [...ranking.data, { region: 'Outlier', total: 1e15 }],
    encoding: {
      ...ranking.encoding,
      x: { ...ranking.encoding.x, scale: { clip: true, domain: [0, 100] } },
    },
  };
  const layout = compileChart(spec, { width: 330, height: 400 });
  expect((layout.marks as RectMark[]).map((m) => [m.label?.text, m.label?.style.fontSize])).toEqual(
    formatted.map((text) => [text, 14]),
  );
});

it('chooses inside ink against the composited fill while honoring explicit ink', () => {
  for (const [fill, surface, painted] of [
    ['rgba(0,0,0,0.2)', '#ffffff', '#cccccc'],
    ['#ffffff33', '#000000', '#333333'],
    ['#94a3b8', '#ffffff', '#94a3b8'],
  ]) {
    const spec = {
      ...ranking,
      mark: { type: 'bar', fill },
      labels: { ...ranking.labels, placement: 'inside' },
    };
    const options = { width: 680, height: 400, hostTheme: { '--oc-bg': surface } };
    const first = compileChart(spec, options).marks[0] as RectMark;
    expect(first.fill).toBe(fill);
    expect(first.label).toMatchObject({ visible: true, halo: false, text: '$100k' });
    expect(contrastRatio(first.label!.style.fill, painted)).toBeGreaterThanOrEqual(4.5);
    const explicit = compileChart(
      { ...spec, labels: { ...spec.labels, color: '#6644aa' } },
      options,
    ).marks[0] as RectMark;
    expect(explicit.label?.style.fill).toBe('#6644aa');
  }
});

it('reserves only the formatted endpoints even with a huge intermediate observation', () => {
  const layout = compileChart(
    {
      ...ranking,
      data: [ranking.data[0], { region: 'Česko', total: 1e15 }, ranking.data[2]],
      labels: { ...ranking.labels, density: 'endpoints' },
    },
    { width: 330, height: 400 },
  );
  const edge = layout.area.x + layout.area.width + 12 + estimateTextWidth('$100k', 14, 600);
  const marks = layout.marks as RectMark[];
  expect(marks.map((m) => m.label?.text)).toEqual(['$100k', undefined, '$0k']);
  expect(marks[0].label!.x).toBeCloseTo(edge);
  expect(marks[2].label!.x).toBeCloseTo(edge);
});

it('requires a full pixel between consecutive rows at the authored size', () => {
  const options = { width: 680, height: 320 };
  const data = Array.from({ length: 10 }, (_, i) => ({ region: String(i), total: i }));
  const base = compileChart({ ...ranking, data }, options).marks as RectMark[];
  const step = base[1].y - base[0].y;
  for (const gap of [0.9, 1.1]) {
    const fontSize = (step - gap) / 1.2;
    const spec = { ...ranking, data, labels: { ...ranking.labels, fontSize } };
    const marks = compileChart(spec, options).marks as RectMark[];
    expect(marks.map((m) => [m.cornerRadius, m.label?.style.fontSize])).toEqual(
      data.map(() => [gap < 1 ? 2 : 0, fontSize]),
    );
  }
});
