import { type DesignDiagnostic, estimateTextWidth } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';

const columns = {
  mark: 'bar',
  data: [
    { name: 'A very long category label that rotates', value: 20 },
    { name: 'Another very long category label that rotates', value: -5 },
  ],
  encoding: { x: { field: 'name', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
};

describe('value-label capacity uses the actual measured figure frame', () => {
  for (const width of [330, 390]) {
    for (const height of [250, 300]) {
      it(`suppresses outside labels before reserving an unusable plot at ${width}x${height}`, () => {
        const diagnostics: DesignDiagnostic[] = [];
        const base = compileChart({ ...columns, labels: { fontSize: 32 } }, { width, height });
        const next = compileChart(
          { ...columns, labels: { fontSize: 32, placement: 'outside' } },
          { width, height, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
        );
        expect(next.area).toEqual(base.area);
        // Inside labels fit both bars; the outside request keeps both bars but drops their labels.
        expect(
          base.marks.flatMap((mark) => (mark.type === 'rect' ? [mark.label?.visible] : [])),
        ).toEqual([true, true]);
        expect(next.marks.flatMap((mark) => (mark.type === 'rect' ? [mark.label] : []))).toEqual([
          undefined,
          undefined,
        ]);
        expect(
          diagnostics.some(
            (diagnostic) =>
              diagnostic.code === 'layout.value-labels.labels-suppressed' &&
              diagnostic.path === '/labels/placement',
          ),
        ).toBe(true);
      });
    }
  }
  it('retains outside labels when the complete frame has at least the minimum usable plot', () => {
    const layout = compileChart(
      { ...columns, labels: { fontSize: 32, placement: 'outside' } },
      { width: 390, height: 500 },
    );
    expect(layout.area.height).toBeGreaterThanOrEqual(60);
    expect(layout.marks.some((mark) => mark.type === 'rect' && mark.label?.visible)).toBe(true);
  });
});

it('includes authored header and chrome bands in outside-label capacity', () => {
  const spec = {
    ...columns,
    chromeLayout: 'subtract' as const,
    chrome: {
      title: 'A fixed-height figure with a measured header',
      subtitle: 'The title, subtitle and footer keep their reservations',
      source: 'Illustrative data',
    },
    encoding: {
      ...columns.encoding,
      y: {
        ...columns.encoding.y,
        axis: { title: 'Measured units', titleAngle: 0, titleAnchor: 'end' },
      },
    },
  };
  const diagnostics: DesignDiagnostic[] = [];
  const base = compileChart({ ...spec, labels: { fontSize: 32 } }, { width: 390, height: 400 });
  const layout = compileChart(
    { ...spec, labels: { placement: 'outside', fontSize: 32 } },
    { width: 390, height: 400, onDiagnostic: (diagnostic) => diagnostics.push(diagnostic) },
  );
  expect(layout.area).toEqual(base.area);
  expect(base.marks.flatMap((mark) => (mark.type === 'rect' ? [mark.label?.visible] : []))).toEqual(
    [true, true],
  );
  expect(layout.marks.flatMap((mark) => (mark.type === 'rect' ? [mark.label] : []))).toEqual([
    undefined,
    undefined,
  ]);
  expect(
    diagnostics.some((diagnostic) => diagnostic.code === 'layout.value-labels.labels-suppressed'),
  ).toBe(true);
});

it.each([
  [400, false],
  [440, false],
  [480, false],
  [520, false],
  [560, false],
  // Only the lower panel reserves an x-axis band (x is shared), so at 600px the
  // upper panel has room for both label bands above the minimum plot.
  [600, true],
])('faceted outside labels retain the minimum plot after each measured header at %ipx', (height, labelled) => {
  const layout = compileChart(
    {
      ...columns,
      height,
      data: columns.data.flatMap((row) => [
        { ...row, region: 'North' },
        { ...row, region: 'South' },
      ]),
      encoding: {
        ...columns.encoding,
        row: { field: 'region', type: 'nominal' },
        y: {
          ...columns.encoding.y,
          axis: { title: 'Measured units', titleAngle: 0, titleAnchor: 'end' },
        },
      },
      labels: { placement: 'outside', fontSize: 32 },
    },
    { width: 390, height },
  );
  // 32px labels above the positive bar and below the negative one keep their
  // bands only while each panel stays at the 60px minimum; below that, both panels
  // keep their bars and drop the labels.
  expect(
    layout.facet!.panels.map((panel) => [
      panel.area.height >= 60,
      panel.marks.flatMap((mark) => (mark.type === 'rect' ? [mark.label?.visible === true] : [])),
    ]),
  ).toEqual([
    [true, [labelled, labelled]],
    [true, [labelled, labelled]],
  ]);
});

describe('faceted outside labels with room for the minimum plot', () => {
  const faceted = (
    width: number,
    axisTick: number,
    placement?: 'outside',
    onDiagnostic?: (diagnostic: DesignDiagnostic) => void,
  ) =>
    compileChart(
      {
        ...columns,
        data: columns.data.flatMap((row) => [
          { ...row, region: 'North' },
          { ...row, region: 'South' },
        ]),
        encoding: { ...columns.encoding, row: { field: 'region', type: 'nominal' } },
        labels: { fontSize: 32, ...(placement ? { placement } : {}) },
        theme: { fonts: { sizes: { axisTick } } },
      },
      { width, height: 1000, onDiagnostic },
    );
  for (const width of [330, 360, 680])
    for (const axisTick of [12, 14]) {
      it(`keeps both panels' labels in measured bands at ${width}px/${axisTick}px`, () => {
        const diagnostics: DesignDiagnostic[] = [];
        // Adaptive labels sit inside these bars, so this frame reserves no value bands.
        const adaptive = faceted(width, axisTick);
        const layout = faceted(width, axisTick, 'outside', (diagnostic) =>
          diagnostics.push(diagnostic),
        );
        // A 32px label takes a 38.4px line plus an 8px gap: above 20 and below -5.
        const band = 32 * 1.2 + 8;
        const half =
          Math.max(estimateTextWidth('20', 32, 600), estimateTextWidth('−5', 32, 600)) / 2;
        expect(diagnostics).toEqual([]);
        expect(layout.facet!.panels.map((panel) => panel.key)).toEqual(['North', 'South']);
        layout.facet!.panels.forEach((panel, index) => {
          const unlabeled = adaptive.facet!.panels[index].area;
          expect(panel.area.height).toBeGreaterThanOrEqual(60);
          expect(panel.area).toEqual({
            x: expect.closeTo(unlabeled.x + half, 6),
            y: expect.closeTo(unlabeled.y + band, 6),
            width: expect.closeTo(unlabeled.width - 2 * half, 6),
            height: expect.closeTo(unlabeled.height - 2 * band, 6),
          });
          const [positive, negative] = panel.marks.filter((mark) => mark.type === 'rect');
          const bottom = panel.area.y + panel.area.height;
          expect([positive.label?.text, positive.label?.visible]).toEqual(['20', true]);
          expect([negative.label?.text, negative.label?.visible]).toEqual(['−5', true]);
          // 20 tops the plot, so its label sits in the band above; -5's sits in the band below.
          expect(positive.y).toBeCloseTo(panel.area.y, 6);
          expect(positive.label!.y).toBeGreaterThan(panel.area.y - band);
          expect(positive.label!.y).toBeLessThan(positive.y);
          expect(negative.y + negative.height).toBeLessThanOrEqual(bottom);
          expect(negative.label!.y).toBeGreaterThan(bottom);
          expect(negative.label!.y).toBeLessThan(bottom + band);
        });
      });
    }
});

describe('precision in a shared facet value column', () => {
  for (const width of [330, 360, 680])
    for (const axisTick of [12, 14]) {
      it.each([
        {
          density: 'all',
          values: [1.25, 999, 1000, 5],
          expected: [
            ['1.25', '999.00'],
            ['1k', '5'],
          ],
        },
        {
          density: 'endpoints',
          values: [1.2, 999, 1, 2],
          expected: [
            ['1.2', '999.0'],
            ['1', '2'],
          ],
        },
      ] as const)(`measures $density in each panel at ${width}px/${axisTick}px`, ({
        density,
        values,
        expected,
      }) => {
        const layout = compileChart(
          {
            mark: 'bar',
            data: values.map((value, i) => ({
              panel: i < 2 ? 'A' : 'B',
              group: i % 2 === 0 ? 'X' : 'Y',
              value,
            })),
            encoding: {
              x: { field: 'value', type: 'quantitative' },
              y: { field: 'group', type: 'nominal' },
              row: { field: 'panel', type: 'nominal' },
            },
            theme: { fonts: { sizes: { axisTick } } },
            labels: { placement: 'column', density },
          },
          {
            width,
            height: 500,
            measureText: (text, size) => ({ width: text.length * 8, height: size * 1.2 }),
          },
        );
        const panels = layout.facet!.panels;
        const labels = panels.map(({ area, marks }) =>
          marks
            .filter((mark) => mark.type === 'rect')
            .map(({ label }) => {
              expect(label?.visible).toBe(true);
              const right = label!.x - (area.x + area.width);
              expect(right - label!.text.length * 8).toBeGreaterThanOrEqual(12 - 1e-6);
              return label!.text;
            }),
        );
        expect(labels).toEqual(expected);
      });
    }
});

it('reserves the tabular value width in the publisher font in each facet', () => {
  const layout = compileChart(
    {
      mark: 'bar',
      data: ['North', 'South'].flatMap((panel) => [
        { panel, value: 10, group: 'A' },
        { panel, value: 125, group: 'B' },
      ]),
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'group', type: 'nominal' },
        facet: { field: 'panel', type: 'nominal', columns: 2 },
      },
      theme: { fonts: { family: 'Publisher' } },
      labels: { placement: 'column', density: 'all' },
    },
    {
      width: 680,
      height: 420,
      measureText: (_text, size, _weight, family, variant) => ({
        width: family === 'Publisher' && variant === 'tabular-nums' ? 80 : 20,
        height: size * 1.2,
      }),
    },
  );
  const panels = layout.facet!.panels;
  // Right-aligned values sit 12px past the bar plus the 80px figure width.
  const expected = [
    ['10', true, 92],
    ['125', true, 92],
  ];
  expect(
    panels.map(({ area, marks }) =>
      marks.map((mark) => {
        if (mark.type !== 'rect') throw new Error('Expected a bar');
        return [mark.label?.text, mark.label?.visible, mark.label!.x - (area.x + area.width)];
      }),
    ),
  ).toEqual([expected, expected]);
});
