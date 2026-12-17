/** Tick retention and final plot reservations for comparison graphics. */
import type { ChartSpec, MeasureTextFn } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileChart } from '../../compile';

const years = ['2019', '2020', '2021', '2022', '2023'];
const grouped: ChartSpec = {
  mark: 'bar',
  data: years.flatMap((year, i) =>
    ['East', 'West'].map((region, j) => ({ year, region, total: 50 + i * 60 + j * 60 })),
  ),
  encoding: {
    x: { field: 'year', type: 'nominal' },
    y: { field: 'total', type: 'quantitative', stack: null, scale: { domain: [0, 350] } },
    color: { field: 'region', type: 'nominal' },
  },
  labels: { density: 'none' },
  frame: { left: 54, right: 13 },
};
const measureText: MeasureTextFn = (text, size, _, family, variant) => ({
  width: text.length * size * (family === 'Georgia' && variant === 'tabular-nums' ? 0.65 : 0.8),
  height: size * 1.2,
});

it('keeps horizontal years with eight pixels between shaped runs and restores the 350 guide', () => {
  for (const width of [320, 330, 360, 680])
    for (const axisTick of [12, 13, 14]) {
      const options = {
        width,
        height: 340,
        measureText,
        theme: { fonts: { family: 'Georgia', sizes: { axisTick } } },
      };
      const layout = compileChart(grouped, options);
      const flat = compileChart(
        {
          ...grouped,
          encoding: { ...grouped.encoding, x: { ...grouped.encoding.x, axis: { labelAngle: 0 } } },
        },
        options,
      );
      expect(layout.axes.x?.ticks.map((t) => t.label)).toEqual(years);
      expect(layout.axes.x?.tickAngle).toBeUndefined();
      expect(layout.area).toEqual(flat.area);
      expect(layout.axes.y?.ticks.map((t) => t.label)).toEqual([
        '0',
        '50',
        '100',
        '150',
        '200',
        '250',
        '300',
        '350',
      ]);
      expect(layout.axes.y?.gridlines.map((g) => g.position)).toEqual(
        layout.axes.y?.ticks.map((t) => t.position),
      );
    }
});

it('reserves the drawn angle for formatted band ticks, including capped and authored rotations', () => {
  for (const axisTick of [12, 13, 14])
    for (const width of [320, 330, 360, 680]) {
      const options = {
        width,
        height: 440,
        measureText,
        theme: { fonts: { family: 'Georgia', sizes: { axisTick } } },
      };
      const chart = (axis: Record<string, unknown>) =>
        compileChart(
          { ...grouped, encoding: { ...grouped.encoding, x: { ...grouped.encoding.x, axis } } },
          options,
        );
      const padded = chart({ labelPrefix: 'FY ', labelSuffix: ' AD' });
      const flat = chart({ labelAngle: 0 });
      const angle = width === 680 ? undefined : -45;
      expect(padded.axes.x!.ticks.map((t) => t.label)).toEqual(
        years.map((year) => `FY ${year} AD`),
      );
      expect(padded.axes.x!.tickAngle).toBe(angle);
      expect(padded.area.height + padded.axes.x!.extent!).toBeCloseTo(
        flat.area.height + flat.axes.x!.extent!,
      );
      const capped = chart({ values: ['2019', '2023'], labelPrefix: 'FY ' });
      expect(capped.axes.x!.ticks.map((t) => t.label)).toEqual(['FY 2019', 'FY 2023']);
      expect(capped.axes.x!.tickAngle).toBeUndefined();
      expect(capped.area).toEqual(flat.area);
      expect(chart({ labelAngle: -90 }).axes.x!.tickAngle).toBe(-90);
    }
});

it('recovers two discretionary pixels only when the automatic line guides improve', () => {
  const spec = {
    mark: 'line',
    data: [
      { x: 'A', v: -6 },
      { x: 'B', v: 10 },
    ],
    encoding: {
      x: { field: 'x', type: 'ordinal' },
      y: {
        field: 'v',
        type: 'quantitative',
        axis: { format: '+.0f' },
        scale: { domain: [-6, 10] },
      },
    },
    chrome: { title: 'Growth', subtitle: 'Change in GDP' },
  };
  const draw = (height: number, chromeToChart?: number) =>
    compileChart(spec, {
      width: 680,
      height,
      theme: {
        fonts: { sizes: { axisTick: 13, subtitle: 15 } },
        ...(chromeToChart ? { spacing: { chromeToChart } } : {}),
      },
    });
  const original = draw(424, 16);
  const fitted = draw(424);
  expect(original.axes.y!.ticks.map((t) => t.label)).toEqual(['−5', '+0', '+5', '+10']);
  expect(fitted.axes.y!.ticks.map((t) => t.label)).toEqual([
    '−6',
    '−4',
    '−2',
    '+0',
    '+2',
    '+4',
    '+6',
    '+8',
    '+10',
  ]);
  expect(fitted.area).toEqual(draw(424, 14).area);
  expect(fitted.area.height).toBeCloseTo(original.area.height + 2);
  expect(draw(420).area).toEqual(draw(420, 16).area);
});

const departments = [
  'Contrôle de gestion',
  'Marketing',
  'Personal',
  'IT',
  'Atención',
  'Legal',
  'Compras',
];
const translated: ChartSpec = {
  mark: 'bar',
  data: departments.map((name, index) => ({ name, value: 10 + index })),
  encoding: {
    x: { field: 'name', type: 'nominal' },
    y: { field: 'value', type: 'quantitative', axis: { title: 'Budget' } },
  },
};

it('leaves the first diagonal over its own column when edge clamping would put it over the second', () => {
  for (const width of [320, 330, 360, 680])
    for (const axisTick of [12, 13, 14]) {
      const layout = compileChart(translated, {
        width,
        height: 440,
        measureText,
        theme: { fonts: { family: 'Georgia', sizes: { axisTick } } },
      });
      const axis = layout.axes.x!;
      expect(axis.tickLabelStyle.fontSize).toBe(axisTick);
      expect(axis.ticks.map((t) => t.fullLabel ?? t.label)).toEqual(departments);
      const [first, second] = axis.ticks;
      const gap =
        (second.labelPosition ?? second.position) - (first.labelPosition ?? first.position);
      expect(gap * Math.SQRT1_2).toBeGreaterThanOrEqual(1.2 * axisTick + 4);
      expect(first.labelPosition ?? first.position).toBeCloseTo(first.position);
      expect(first.label.endsWith('…')).toBe(axisTick !== 12);
    }
});

it('borrows just enough for a measured category without giving away more than half the frame', () => {
  const name = 'Services de communication';
  const signed: ChartSpec = {
    mark: 'bar',
    data: [
      { name, v: 38 },
      { name: 'Commerce', v: -1 },
    ],
    encoding: {
      x: { field: 'v', type: 'quantitative' },
      y: { field: 'name', type: 'nominal' },
    },
  };
  for (const axisTick of [12, 13, 14]) {
    const measured = 11.8 * axisTick;
    const options = {
      width: 320,
      height: 400,
      theme: { fonts: { sizes: { axisTick } } },
      measureText: (text: string, size: number) => ({
        width: text === name ? 11.8 * size : size * text.length * 0.5,
        height: size * 1.2,
      }),
    };
    const layout = compileChart(signed, options);
    expect(layout.axes.y!.ticks.map((t) => t.label)).toEqual([name, 'Commerce']);
    expect(layout.area.x).toBe(axisTick === 14 ? 144 : Math.ceil(measured + 6));
    const fixed = compileChart({ ...signed, frame: { left: 130 } }, options);
    expect(fixed.area.x).toBe(130);
    expect(fixed.axes.y!.ticks[0].fullLabel).toBe(name);
  }
});
