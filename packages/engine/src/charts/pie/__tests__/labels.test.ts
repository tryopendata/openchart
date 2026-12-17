import type { ArcMark, ChartLayout, ChartSpec, ResolvedLabel } from '@opendata-ai/openchart-core';
import {
  computeLabelBounds,
  detectCollision,
  estimateTextWidth,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import { computePieLabels } from '../labels';
import { expectUnlabelledFallback } from './pie.test-support';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const chartArea = { x: 0, y: 0, width: 400, height: 400 };
const center = { x: 200, y: 200 };
const outerRadius = 150;

function makeArc(category: string, value: number, startAngle: number, endAngle: number): ArcMark {
  const midAngle = (startAngle + endAngle) / 2;
  const centroidRadius = outerRadius * 0.6;
  return {
    type: 'arc',
    path: '', // SVG path not needed for label computation
    centroid: {
      x: center.x + Math.sin(midAngle) * centroidRadius,
      y: center.y - Math.cos(midAngle) * centroidRadius,
    },
    center,
    innerRadius: 0,
    outerRadius,
    startAngle,
    endAngle,
    fill: '#4e79a7',
    stroke: '#ffffff',
    strokeWidth: 2,
    data: { category, value },
    aria: { label: `${category}: ${value} (${Math.round(value)}%)` },
  };
}

// Three slices: top-right, bottom-right, left
const marks: ArcMark[] = [
  makeArc('Alpha', 50, 0, Math.PI * 0.8),
  makeArc('Beta', 30, Math.PI * 0.8, Math.PI * 1.4),
  makeArc('Gamma', 20, Math.PI * 1.4, Math.PI * 2),
];

// A browser-share long tail: the eight small slices crowd the top left, where
// the last two labels find no free spot.
const browsers: ArcMark[] = [];
for (const [name, share] of [
  ['Chrome', 66],
  ['Safari', 18],
  ['Edge', 5],
  ['Firefox', 3],
  ['Opera', 2],
  ['Samsung', 2],
  ['Brave', 1],
  ['Vivaldi', 1],
  ['Yandex', 1],
  ['Other', 1],
] as const) {
  const start = browsers.at(-1)?.endAngle ?? 0;
  browsers.push(makeArc(name, share, start, start + (share / 100) * Math.PI * 2));
}

const BROWSER_LABELS = [
  'Chrome 66%',
  'Safari 18%',
  'Edge 5%',
  'Firefox 3%',
  'Opera 2%',
  'Samsung 2%',
  'Brave 1%',
  'Vivaldi 1%',
  'Yandex 1%',
  'Other 1%',
];

/**
 * Asserts each label's text, index into the original marks and visibility, and
 * that only a visible label has a leader, from its anchor to its own slice.
 */
function expectLabels(
  labels: ResolvedLabel[],
  source: ArcMark[],
  expected: [text: string, index: number, visible: boolean][],
) {
  expect(labels.map((label) => [label.text, label.index, label.visible])).toEqual(expected);
  for (const label of labels) {
    expect(label.connector).toEqual(
      label.visible
        ? {
            from: { x: label.x, y: label.y },
            to: source[label.index!].centroid,
            stroke: '#333333',
            style: 'straight',
            arrow: false,
          }
        : undefined,
    );
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('computePieLabels density modes', () => {
  it('shows every crowded label with density "all"', () => {
    expectLabels(
      computePieLabels(browsers, chartArea, 'all'),
      browsers,
      BROWSER_LABELS.map((text, i) => [text, i, true]),
    );
  });

  it.each([
    ['auto', 'auto'],
    ['the default', undefined],
  ] as const)('hides the crowded labels that find no free spot with %s density', (_, density) => {
    expectLabels(
      computePieLabels(browsers, chartArea, density),
      browsers,
      BROWSER_LABELS.map((text, i) => [text, i, i < 8]),
    );
  });

  it('labels the first and last slices of the original array with density "endpoints"', () => {
    // The last label keeps index 9, not its position 1 in the filtered pair, so
    // the caller captions the last wedge rather than the second.
    expectLabels(computePieLabels(browsers, chartArea, 'endpoints'), browsers, [
      ['Chrome 66%', 0, true],
      ['Other 1%', 9, true],
    ]);
  });

  it('labels a lone slice with density "endpoints"', () => {
    expectLabels(computePieLabels([marks[0]], chartArea, 'endpoints'), marks, [
      ['Alpha 50%', 0, true],
    ]);
  });

  it('returns no labels with density "none" or no slices', () => {
    expect(computePieLabels(browsers, chartArea, 'none')).toEqual([]);
    expect(computePieLabels([], chartArea, 'all')).toEqual([]);
  });
});

describe('computePieLabels text', () => {
  it('shows the formatted raw value when a value formatter is supplied', () => {
    const labels = computePieLabels(marks, chartArea, 'all', '#333333', {
      formatValue: (v) => `$${v}M`,
    });
    expect(labels.map((label) => label.text)).toEqual(['Alpha $50M', 'Beta $30M', 'Gamma $20M']);
  });

  it('label font family comes from the theme', () => {
    const labels = computePieLabels(marks, chartArea, 'all', '#333333', {
      fontFamily: 'Charter, serif',
    });
    expect(labels.map((label) => label.style.fontFamily)).toEqual(Array(3).fill('Charter, serif'));
  });
});

describe('pie label affixes', () => {
  const spec: ChartSpec = {
    mark: 'arc',
    data: [
      { party: 'Labour', seats: 180 },
      { party: 'Other', seats: 225 },
    ],
    encoding: {
      theta: { field: 'seats', type: 'quantitative' },
      color: { field: 'party', type: 'nominal' },
    },
  };

  it.each([
    [',.0f', 'Labour ~180 seats'],
    [undefined, 'Labour ~44.4% seats'],
  ])('wraps only the value with format %s', (format, expected) => {
    const layout = compileChart(
      { ...spec, labels: { density: 'all', format, prefix: '~', suffix: ' seats' } },
      { width: 680, height: 446 },
    );
    expect(
      layout.marks
        .filter((mark) => mark.type === 'arc')
        .find((mark) => mark.data.party === 'Labour')?.label?.text,
    ).toBe(expected);
  });

  it('preserves unadorned text', () => {
    const layout = compileChart(
      { ...spec, labels: { density: 'all' } },
      { width: 680, height: 446 },
    );
    expect(
      layout.marks
        .filter((mark) => mark.type === 'arc')
        .find((mark) => mark.data.party === 'Labour')?.label?.text,
    ).toBe('Labour 44.4%');
  });
});

describe('pie text anchors and collision boxes', () => {
  it.each([
    'all',
    'auto',
  ] as const)('anchors both sides at the leader endpoint with density %s', (density) => {
    const labels = computePieLabels(marks, chartArea, density);
    // Alpha sits right of centre; Beta and Gamma sit left.
    expect(labels.map((label) => [label.index, label.style.textAnchor])).toEqual([
      [0, 'start'],
      [1, 'end'],
      [2, 'end'],
    ]);
    for (const label of labels) {
      const mark = marks[label.index!];
      const angle = (mark.startAngle + mark.endAngle) / 2;
      // The 'central' line's bottom corner sits on the leader end, 12px past the rim.
      expect(label.x).toBeCloseTo(center.x + Math.sin(angle) * (outerRadius + 12), 9);
      expect(label.y).toBeCloseTo(
        center.y - Math.cos(angle) * (outerRadius + 12) - (11 * 1.2) / 2,
        9,
      );
      expect(label.connector?.from).toEqual({ x: label.x, y: label.y });
    }
  });

  it('separates overlapping left labels using their full text boxes', () => {
    const overlapping = [
      makeArc('First', 50, Math.PI, Math.PI * 1.5),
      makeArc('Second', 50, Math.PI, Math.PI * 1.5),
    ];
    const labels = computePieLabels(overlapping, chartArea, 'auto');
    expect(labels.map((label) => label.visible)).toEqual([true, true]);
    const boxes = labels.map(computeLabelBounds);
    expect(detectCollision(boxes[0], boxes[1])).toBe(false);
    const labelX = center.x + Math.sin(Math.PI * 1.25) * (outerRadius + 12);
    expect(boxes[0].x + boxes[0].width).toBeCloseTo(labelX);
    expect(boxes[1].x + boxes[1].width).toBeCloseTo(labelX);
  });

  it('nudges a colliding line down rather than above the plot top', () => {
    // Both radial lines fit below the plot top at y=20; the usual upward nudge
    // would start the second line 3.8px above it.
    const crowded = [
      makeArc('First', 50, Math.PI * 2 - 0.4, Math.PI * 2 - 0.2),
      makeArc('Second', 50, Math.PI * 2 - 0.4, Math.PI * 2 - 0.2),
    ];
    const plot = { x: 0, y: 20, width: 400, height: 380 };
    const labels = computePieLabels(crowded, plot, 'auto');
    const line = 11 * 1.2;
    expect(labels.map((label) => [label.text, label.visible])).toEqual([
      ['First 50%', true],
      ['Second 50%', true],
    ]);
    const radialY = center.y - Math.cos(Math.PI * 2 - 0.3) * (outerRadius + 12) - line / 2;
    expect(labels[0].y).toBeCloseTo(radialY, 9);
    expect(labels[0].y - 1.2 * line - line / 2).toBeLessThan(plot.y);
    expect(labels[1].y).toBeCloseTo(radialY + 1.2 * line, 9);
    expect(labels[1].x).toBeCloseTo(labels[0].x, 9);
  });
});

describe('pie labels at the plot edges', () => {
  // The five-country arc with a top legend from layout-invariants.test.ts.
  const COUNTRIES = [
    'United States of America',
    'United Kingdom of Great Britain',
    "People's Republic of China",
    'Federal Republic of Germany',
    'Commonwealth of Australia',
  ];
  const LINE = 11 * 1.2;
  const LEADER = 12;

  function countrySpec(axisTick: number, innerRadius?: number): ChartSpec {
    return {
      mark: innerRadius ? { type: 'arc', innerRadius } : 'arc',
      data: COUNTRIES.map((category, i) => ({ category, value: (i + 1) * 15 })),
      encoding: {
        theta: { field: 'value', type: 'quantitative' },
        color: { field: 'category', type: 'nominal' },
      },
      legend: { position: 'top', show: true },
      chrome: { title: 'Chart Title', subtitle: 'A subtitle for context' },
      theme: { fonts: { sizes: { axisTick } } },
    };
  }

  function arcs(layout: ChartLayout) {
    return layout.marks.filter((mark): mark is ArcMark => mark.type === 'arc');
  }

  /** The leader end at the slice's mid angle, where the text's bottom corner sits. */
  function radialEnd(mark: ArcMark) {
    const angle = (mark.startAngle + mark.endAngle) / 2;
    const radius = mark.outerRadius + LEADER;
    return {
      x: mark.center.x + Math.sin(angle) * radius,
      y: mark.center.y - Math.cos(angle) * radius,
    };
  }

  /** The drawn line's box: the 'central' baseline centres the line on label.y. */
  function drawnBox(label: NonNullable<ArcMark['label']>) {
    const width = estimateTextWidth(label.text, 11, 500);
    const x = label.style.textAnchor === 'end' ? label.x - width : label.x;
    return { x, y: label.y - LINE / 2, width, height: LINE };
  }

  /**
   * Every visible label's whole line lies inside the plot, clear of the other
   * lines, with a connector from its anchor to its own slice.
   */
  function expectLabelsInsidePlot(layout: ChartLayout) {
    const { area } = layout;
    const labelled = arcs(layout).filter((mark) => mark.label?.visible);
    expect(labelled.length).toBeGreaterThan(0);
    const boxes = labelled.map((mark) => drawnBox(mark.label!));
    for (const [i, mark] of labelled.entries()) {
      const box = boxes[i];
      expect(box.x).toBeGreaterThanOrEqual(area.x);
      expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
      expect(box.y).toBeGreaterThanOrEqual(area.y - 1e-9);
      expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height + 1e-9);
      for (const other of boxes.slice(i + 1)) expect(detectCollision(box, other)).toBe(false);
      expect(mark.label!.connector?.from).toEqual({ x: mark.label!.x, y: mark.label!.y });
      expect(mark.label!.connector?.to).toEqual(mark.centroid);
    }
  }

  describe.each([12, 14])('%spx ticks', (axisTick) => {
    it.each([
      ['pie', undefined],
      ['donut', 0.5],
    ] as const)('slides the top %s label down its leader to fit at 680x400', (_, innerRadius) => {
      const layout = compileChart(countrySpec(axisTick, innerRadius), { width: 680, height: 400 });
      const marks = arcs(layout);
      expect(marks.map((mark) => [mark.label?.text, mark.label?.visible])).toEqual([
        ['Commonwealth of Australia 33.3%', true],
        ['Federal Republic of Germany 26.7%', true],
        ["People's Republic of China 20%", true],
        ['United Kingdom of Great Britain 13.3%', true],
        ['United States of America 6.7%', true],
      ]);
      expect(marks[0].innerRadius).toBeCloseTo((innerRadius ?? 0) * marks[0].outerRadius);
      expectLabelsInsidePlot(layout);
      // Every line keeps the leader's distance from the slices.
      for (const mark of marks) {
        expect(
          Math.hypot(mark.label!.x - mark.center.x, mark.label!.y + LINE / 2 - mark.center.y),
        ).toBeGreaterThanOrEqual(mark.outerRadius + LEADER - 1e-9);
      }

      // On its radial leader end the top line would start above the plot.
      const top = marks[4];
      const end = radialEnd(top);
      expect(end.y - LINE).toBeLessThan(layout.area.y - 2);
      // It slides on the leader circle to the first height where it fits, on its own side.
      expect(top.label!.y).toBeCloseTo(layout.area.y + LINE / 2, 9);
      expect(top.label!.x).toBeCloseTo(
        top.center.x -
          Math.sqrt(
            (top.outerRadius + LEADER) ** 2 - (top.label!.y + LINE / 2 - top.center.y) ** 2,
          ),
        9,
      );
      expect(top.label!.style.textAnchor).toBe('end');

      // Lines that already fit stay on their radial leader ends.
      for (const mark of marks.slice(0, 4)) {
        const fitted = radialEnd(mark);
        expect(mark.label!.x).toBeCloseTo(fitted.x, 9);
        expect(mark.label!.y).toBeCloseTo(fitted.y - LINE / 2, 9);
      }
    });

    it.each([320, 330, 360])('falls back to the unlabelled pie at %spx', (width) => {
      const spec = countrySpec(axisTick);
      const layout = compileChart(spec, { width, height: 400 });
      expect(arcs(layout)).toHaveLength(5);
      expect(arcs(layout).filter((mark) => mark.label?.visible)).toEqual([]);
      expectUnlabelledFallback(spec, layout, width, 400);
    });

    it('keeps every leader end on a plot tall enough for the top line', () => {
      const layout = compileChart(countrySpec(axisTick), { width: 680, height: 560 });
      const marks = arcs(layout);
      expect(marks.filter((mark) => mark.label?.visible)).toHaveLength(5);
      expectLabelsInsidePlot(layout);
      for (const mark of marks) {
        const end = radialEnd(mark);
        expect(mark.label!.x).toBeCloseTo(end.x, 9);
        expect(mark.label!.y).toBeCloseTo(end.y - LINE / 2, 9);
      }
    });

    it('lifts a bottom label that would end below a short plot', () => {
      const layout = compileChart(
        {
          mark: 'arc',
          data: ['North', 'South', 'West'].map((region) => ({ region, value: 1 })),
          encoding: {
            theta: { field: 'value', type: 'quantitative' },
            color: { field: 'region', type: 'nominal' },
          },
          chrome: { title: 'Chart Title' },
          theme: { fonts: { sizes: { axisTick } } },
        },
        { width: 680, height: 200 },
      );
      const bottom = arcs(layout).find((mark) => mark.data.region === 'South')!;
      expect(bottom.label).toMatchObject({ text: 'South 33.3%', visible: true });
      expect(radialEnd(bottom).y).toBeGreaterThan(layout.area.y + layout.area.height + 2);
      expect(bottom.label!.y).toBeCloseTo(layout.area.y + layout.area.height - LINE / 2, 9);
      // It stays on its leader circle, on its own side.
      expect(
        Math.hypot(bottom.label!.x - bottom.center.x, bottom.label!.y + LINE / 2 - bottom.center.y),
      ).toBeCloseTo(bottom.outerRadius + LEADER, 9);
      expect(bottom.label!.style.textAnchor).toBe('start');
      expectLabelsInsidePlot(layout);
    });

    it('separates two small slices whose labels meet at the top of a donut', () => {
      const layout = compileChart(
        {
          mark: { type: 'arc', innerRadius: 60, fillPattern: 'auto' },
          data: [
            { browser: 'Chrome', share: 64 },
            { browser: 'Safari', share: 19 },
            { browser: 'Edge', share: 12 },
            { browser: 'Firefox', share: 4.6 },
            { browser: 'Other', share: 0.4 },
          ],
          animation: false,
          encoding: {
            color: { field: 'browser', type: 'nominal' },
            theta: { field: 'share', type: 'quantitative' },
          },
          chrome: {
            title: 'Browser market share',
            subtitle: 'The sub-1% sliver keeps a solid fill (minimum-area rule)',
          },
          theme: { fonts: { sizes: { axisTick } } },
        },
        { width: 1000, height: 440 },
      );
      const labels = arcs(layout)
        .slice(-2)
        .map((mark) => mark.label!);
      expect(labels.map(({ text, visible }) => [text, visible])).toEqual([
        ['Firefox 4.6%', true],
        ['Other 0.4%', true],
      ]);
      expectLabelsInsidePlot(layout);
      const [firefox, other] = labels.map(drawnBox);
      // Allow for glyphs wider than the estimate in the browser's system font.
      expect(other.x - (firefox.x + firefox.width)).toBeGreaterThanOrEqual(10);
    });

    it.each([680, 1280])('keeps a top line a collision nudges inside the plot at %spx', (width) => {
      // The 2010 electricity donut: the Renewables line meets Oil & Other's at the top.
      const layout = compileChart(
        {
          mark: { type: 'arc', innerRadius: 40 },
          data: [
            { source: 'Coal', share: 40.6 },
            { source: 'Natural Gas', share: 22.2 },
            { source: 'Hydro', share: 16.3 },
            { source: 'Nuclear', share: 12.8 },
            { source: 'Renewables', share: 3.5 },
            { source: 'Oil & Other', share: 4.6 },
          ],
          encoding: {
            theta: { field: 'share', type: 'quantitative' },
            color: { field: 'source', type: 'nominal' },
          },
          legend: { position: 'bottom' },
          chrome: { subtitle: 'in 2010' },
          theme: { fonts: { sizes: { axisTick } } },
        },
        { width, height: 400 },
      );
      expect(arcs(layout).map((mark) => [mark.label?.text, mark.label?.visible])).toEqual([
        ['Coal 40.6%', true],
        ['Natural Gas 22.2%', true],
        ['Hydro 16.3%', true],
        ['Nuclear 12.8%', true],
        ['Oil & Other 4.6%', true],
        ['Renewables 3.5%', true],
      ]);
      expectLabelsInsidePlot(layout);
    });
  });
});
