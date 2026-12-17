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

// The fixed 150px arcs need room on both sides for the long browser names.
const chartArea = { x: -60, y: 0, width: 520, height: 400 };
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
// Brave's label finds no free spot on its own side.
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
    if (!label.visible) {
      expect(label.connector).toBeUndefined();
      continue;
    }
    const mark = source[label.index!];
    expect(label.connector).toMatchObject({
      from: { x: label.x, y: label.y },
      to: mark.centroid,
      stroke: '#333333',
      arrow: false,
    });
    expectSliceEntry(mark, label);
  }
}

/** Trace the actual leader until it first enters the disk, even for narrow slices. */
function expectSliceEntry(mark: ArcMark, label: ResolvedLabel) {
  const { from, to, control, style } = label.connector!;
  expect(style).toBe(control ? 'curve' : 'straight');
  const point = (t: number) => {
    const at = (axis: 'x' | 'y') =>
      control
        ? (1 - t) ** 2 * from[axis] + 2 * t * (1 - t) * control[axis] + t ** 2 * to[axis]
        : from[axis] + (to[axis] - from[axis]) * t;
    return { x: at('x') - mark.center.x, y: at('y') - mark.center.y };
  };
  let lo = 0;
  let hi = 1;
  for (let i = 1; i <= 100; i++) {
    const { x, y } = point(i / 100);
    if (Math.hypot(x, y) < mark.outerRadius) {
      hi = i / 100;
      break;
    }
    lo = i / 100;
  }
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const { x, y } = point(mid);
    if (Math.hypot(x, y) < mark.outerRadius) hi = mid;
    else lo = mid;
  }
  const { x, y } = point(hi);
  const angle = Math.atan2(x, -y);
  const offset = angle - (mark.startAngle + mark.endAngle) / 2;
  const distance = Math.abs(Math.atan2(Math.sin(offset), Math.cos(offset)));
  expect(distance, label.text).toBeLessThanOrEqual((mark.endAngle - mark.startAngle) / 2 + 1e-9);
}

/**
 * Every visible line ends on its own slice's side of the centre, with its
 * bottom corner, where the leader ends, on or beyond the leader circle.
 */
function expectOwnSideLeaders(labels: ResolvedLabel[], source: ArcMark[]) {
  for (const label of labels.filter((label) => label.visible)) {
    const mark = source[label.index!];
    const side = Math.sin((mark.startAngle + mark.endAngle) / 2) > 0 ? 1 : -1;
    expect(side * (label.x - mark.center.x), label.text).toBeGreaterThanOrEqual(0);
    expect(
      Math.hypot(label.x - mark.center.x, label.y + (11 * 1.2) / 2 - mark.center.y),
      label.text,
    ).toBeGreaterThanOrEqual(mark.outerRadius + 12 - 1e-9);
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
  ] as const)('hides the crowded label that finds no free spot with %s density', (_, density) => {
    const labels = computePieLabels(browsers, chartArea, density);
    expectLabels(
      labels,
      browsers,
      BROWSER_LABELS.map((text, i) => [text, i, text !== 'Brave 1%']),
    );
    expectOwnSideLeaders(labels, browsers);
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
    // One line up at the same x, the second line's top corner would sit on the pie.
    const line = 11 * 1.2;
    expect(labels[1].y).toBeCloseTo(labels[0].y - 1.2 * line, 9);
    expect(Math.hypot(labelX - center.x, labels[1].y - line / 2 - center.y)).toBeLessThan(
      outerRadius,
    );
    // It slides out along its leader circle instead.
    expect(labels[1].x).toBeCloseTo(
      center.x - Math.sqrt((outerRadius + 12) ** 2 - (labels[1].y + line / 2 - center.y) ** 2),
      9,
    );
    expectOwnSideLeaders(labels, overlapping);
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
    // Straight down, the second line's leader end would sit inside the pie, so
    // it slides out along its leader circle.
    expect(Math.hypot(labels[0].x - center.x, labels[1].y + line / 2 - center.y)).toBeLessThan(
      outerRadius,
    );
    expect(labels[1].x).toBeCloseTo(
      center.x - Math.sqrt((outerRadius + 12) ** 2 - (labels[1].y + line / 2 - center.y) ** 2),
      9,
    );
    expectOwnSideLeaders(labels, crowded);
  });

  it('nudges a colliding line outward rather than below the plot bottom', () => {
    // Three lines meet at the bottom right. The second takes the row above, and
    // one row down would end the third line below the plot bottom at y=360.
    const crowded = ['First', 'Second', 'Third'].map((name) =>
      makeArc(name, 50, Math.PI - 0.4, Math.PI - 0.2),
    );
    const plot = { x: 0, y: 0, width: 400, height: 360 };
    const labels = computePieLabels(crowded, plot, 'auto');
    const line = 11 * 1.2;
    expect(labels.map((label) => [label.text, label.visible])).toEqual([
      ['First 50%', true],
      ['Second 50%', true],
      ['Third 50%', true],
    ]);
    const radialY = center.y - Math.cos(Math.PI - 0.3) * (outerRadius + 12) - line / 2;
    expect(labels[0].y).toBeCloseTo(radialY, 9);
    expect(labels[1].y).toBeCloseTo(radialY - 1.2 * line, 9);
    expect(radialY + 1.2 * line + line / 2).toBeGreaterThan(plot.y + plot.height);
    expect(labels[2].y).toBeCloseTo(radialY, 9);
    expect(labels[2].x).toBeCloseTo(labels[0].x + 1.1 * estimateTextWidth('Third 50%', 11, 500), 9);
    expectOwnSideLeaders(labels, crowded);
  });
});

it('keeps leaders out of neighboring slices on a short pie with a crowded upper edge', () => {
  const center = { x: 210, y: 47 };
  const crowded = Array.from({ length: 6 }, (_, i) => {
    const degree = Math.PI / 180;
    const mid = (349 + 2 * i) * degree;
    return {
      ...makeArc(`Series ${i + 1}`, 1, mid - degree, mid + degree),
      center,
      outerRadius: 40,
      centroid: { x: center.x + 20 * Math.sin(mid), y: center.y - 20 * Math.cos(mid) },
    };
  });
  const labels = computePieLabels(crowded, { x: 0, y: 0, width: 420, height: 94 });
  for (const label of labels.filter((line) => line.visible)) {
    expectSliceEntry(crowded[label.index!], label);
  }
  expect(labels.filter((label) => label.visible).map((label) => label.text)).toEqual([
    'Series 1 1%',
    'Series 2 1%',
    'Series 3 1%',
    'Series 4 1%',
  ]);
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

  const browserSpec = (data: [string, number][]) => ({
    data: data.map(([browser, share]) => ({ browser, share })),
    encoding: {
      theta: { field: 'share', type: 'quantitative' as const },
      color: { field: 'browser', type: 'nominal' as const },
    },
  });
  // The gallery's basic pie, whose Edge line met Others at the top left at 390px.
  const BROWSER_PIE: ChartSpec = {
    mark: 'arc',
    ...browserSpec([
      ['Chrome', 63.6],
      ['Safari', 19.8],
      ['Edge', 5.3],
      ['Others', 11.3],
    ]),
    chrome: {
      title: 'Chrome Owns Nearly Two-Thirds of the Browser Market',
      subtitle: 'Global desktop and mobile browser share, January 2024 (%)',
      source: 'Source: StatCounter Global Stats',
      byline: 'Chart: OpenChart',
    },
  };
  // The a11y pattern donut: a sub-1% sliver beside Firefox at the top.
  const PATTERN_DONUT: ChartSpec = {
    mark: { type: 'arc', innerRadius: 60, fillPattern: 'auto' },
    ...browserSpec([
      ['Chrome', 64],
      ['Safari', 19],
      ['Edge', 12],
      ['Firefox', 4.6],
      ['Other', 0.4],
    ]),
    animation: false,
    chrome: {
      title: 'Browser market share',
      subtitle: 'The sub-1% sliver keeps a solid fill (minimum-area rule)',
    },
  };
  // The 2023 electricity donut: the pooled Other slice tops Nuclear's line.
  const ELECTRICITY_2023: ChartSpec = {
    mark: { type: 'arc', innerRadius: 40 },
    data: [
      { source: 'Coal', share: 35.2 },
      { source: 'Natural Gas', share: 22.5 },
      { source: 'Hydro', share: 14.8 },
      { source: 'Nuclear', share: 9.2 },
      { source: 'Renewables', share: 15.6 },
      { source: 'Oil & Other', share: 2.7 },
    ],
    encoding: {
      theta: { field: 'share', type: 'quantitative' },
      color: { field: 'source', type: 'nominal' },
    },
    legend: { position: 'bottom' },
    chrome: { subtitle: 'in 2023' },
  };
  const withTicks = (spec: ChartSpec, axisTick: number): ChartSpec => ({
    ...spec,
    theme: { fonts: { sizes: { axisTick } } },
  });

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
   * lines, on its own slice's side of the centre and beyond the leader circle,
   * with a connector from its anchor to its own slice that enters through that slice.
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
      const side = Math.sin((mark.startAngle + mark.endAngle) / 2) > 0 ? 1 : -1;
      expect(mark.label!.style.textAnchor).toBe(side < 0 ? 'end' : 'start');
      expectSliceEntry(mark, mark.label!);
    }
    expectOwnSideLeaders(
      labelled.map((mark) => mark.label!),
      arcs(layout),
    );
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

    it('keeps a sideways nudge inside the left edge on a short pie', () => {
      const layout = compileChart(
        {
          mark: 'arc',
          data: [75, 7, 6, 5, 4, 3].map((value, i) => ({ label: `Part ${i + 1}`, value })),
          encoding: {
            theta: { field: 'value', type: 'quantitative' },
            color: { field: 'label', type: 'nominal' },
          },
          labels: { density: 'auto' },
          theme: { fonts: { sizes: { axisTick } } },
        },
        { width: 280, height: 130 },
      );
      expectLabelsInsidePlot(layout);
      expect(arcs(layout).map((mark) => [mark.label?.text, mark.label?.visible])).toEqual([
        ['Part 1 75%', true],
        ['Part 2 7%', true],
        ['Part 3 6%', true],
        ['Part 4 5%', true],
        ['Part 5 4%', false],
        ['Part 6 3%', false],
      ]);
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

    it('puts the top-left Other line outward of Firefox at the top of a donut', () => {
      const layout = compileChart(withTicks(PATTERN_DONUT, axisTick), { width: 1000, height: 440 });
      const labels = arcs(layout)
        .slice(-2)
        .map((mark) => mark.label!);
      expect(labels.map(({ text, visible }) => [text, visible])).toEqual([
        ['Firefox 4.6%', true],
        ['Other 0.4%', true],
      ]);
      expectLabelsInsidePlot(layout);
      const [firefox, other] = labels.map(drawnBox);
      // Both take the top row. Other moves away from the centre, with half a
      // line for glyphs wider than the estimate in the browser's system font.
      expect(firefox.y).toBeCloseTo(layout.area.y, 9);
      expect(other.y).toBeCloseTo(layout.area.y, 9);
      expect(firefox.x - (other.x + other.width)).toBeGreaterThanOrEqual(LINE / 2);
    });

    it('drops the top-left Edge line below Others rather than across the centre at 390px', () => {
      const layout = compileChart(withTicks(BROWSER_PIE, axisTick), { width: 390, height: 400 });
      const marks = arcs(layout);
      expect(marks.map((mark) => [mark.label?.text, mark.label?.visible])).toEqual([
        ['Chrome 63.6%', true],
        ['Safari 19.8%', true],
        ['Others 11.3%', true],
        ['Edge 5.3%', true],
      ]);
      expectLabelsInsidePlot(layout);
      const [others, edge] = marks.slice(2);
      const { area } = layout;
      // On the top row, the only height inside the plot above Others, its
      // leader circle meets the Others line.
      const radius = edge.outerRadius + LEADER;
      const topX = edge.center.x - Math.sqrt(radius ** 2 - (area.y + LINE - edge.center.y) ** 2);
      const width = estimateTextWidth('Edge 5.3%', 11, 500);
      const othersBox = drawnBox(others.label!);
      expect(detectCollision({ x: topX - width, y: area.y, width, height: LINE }, othersBox)).toBe(
        true,
      );
      // It drops 2.4 lines, below Others, and slides out along its leader circle.
      expect(edge.label!.y).toBeCloseTo(area.y + LINE / 2 + 2.4 * LINE, 9);
      expect(drawnBox(edge.label!).y).toBeGreaterThanOrEqual(othersBox.y + LINE);
      expect(
        Math.hypot(edge.label!.x - edge.center.x, edge.label!.y + LINE / 2 - edge.center.y),
      ).toBeCloseTo(radius, 9);
    });

    it.each([
      ...[330, 360, 390, 680, 1280].map((width) => ['browser pie', width, BROWSER_PIE] as const),
      ...[330, 360, 390, 680, 1280].map(
        (width) => ['pattern donut', width, PATTERN_DONUT] as const,
      ),
      ...[360, 390, 680, 1280].map(
        (width) => ['electricity donut', width, ELECTRICITY_2023] as const,
      ),
    ])('keeps every %s line visible on its own side at %spx', (_, width, spec) => {
      const layout = compileChart(withTicks(spec, axisTick), { width, height: 400 });
      expect(arcs(layout).map((mark) => mark.label?.visible)).toEqual(arcs(layout).map(() => true));
      expectLabelsInsidePlot(layout);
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
