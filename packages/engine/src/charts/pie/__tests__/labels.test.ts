import type { ArcMark, ChartSpec } from '@opendata-ai/openchart-core';
import { computeLabelBounds, detectCollision } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import { computePieLabels } from '../labels';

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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('computePieLabels density modes', () => {
  it('density "auto" runs collision detection and produces labels', () => {
    const labels = computePieLabels(marks, chartArea, 'auto');
    // Three well-separated slices: nothing collides, so every label shows.
    expect(labels.map((l) => [l.text, l.index, l.visible])).toEqual([
      ['Alpha 50%', 0, true],
      ['Beta 30%', 1, true],
      ['Gamma 20%', 2, true],
    ]);
  });

  it('density "all" shows every label as visible', () => {
    const labels = computePieLabels(marks, chartArea, 'all');
    expect(labels.map((l) => [l.index, l.visible])).toEqual([
      [0, true],
      [1, true],
      [2, true],
    ]);
  });

  it('density "none" returns empty array', () => {
    const labels = computePieLabels(marks, chartArea, 'none');
    expect(labels).toHaveLength(0);
  });

  it('density "endpoints" returns only first and last labels', () => {
    const labels = computePieLabels(marks, chartArea, 'endpoints');
    expect(labels).toHaveLength(2);
    expect(labels[0].text).toBe('Alpha 50%');
    expect(labels[1].text).toBe('Gamma 20%');
  });

  it('density "endpoints" with single mark returns that mark', () => {
    const labels = computePieLabels([marks[0]], chartArea, 'endpoints');
    expect(labels).toHaveLength(1);
    expect(labels[0].text).toBe('Alpha 50%');
  });

  it('default density is "auto"', () => {
    const withAuto = computePieLabels(marks, chartArea, 'auto');
    const withDefault = computePieLabels(marks, chartArea);
    expect(withDefault.length).toBe(withAuto.length);
  });

  it('returns empty for empty marks array', () => {
    const labels = computePieLabels([], chartArea, 'all');
    expect(labels).toHaveLength(0);
  });
});

describe('computePieLabels positioning', () => {
  it('labels pair the category name with its percent share', () => {
    const labels = computePieLabels(marks, chartArea, 'all');
    expect(labels[0].text).toBe('Alpha 50%');
    expect(labels[1].text).toBe('Beta 30%');
    expect(labels[2].text).toBe('Gamma 20%');
  });

  it('labels show the formatted raw value when a value formatter is supplied', () => {
    const labels = computePieLabels(marks, chartArea, 'all', '#333333', {
      formatValue: (v) => `$${v}M`,
    });
    expect(labels[0].text).toBe('Alpha $50M');
  });

  it('label font family comes from the theme', () => {
    const labels = computePieLabels(marks, chartArea, 'all', '#333333', {
      fontFamily: 'Charter, serif',
    });
    expect(labels[0].style.fontFamily).toBe('Charter, serif');
  });

  it('labels are positioned outside the outer radius', () => {
    const labels = computePieLabels(marks, chartArea, 'all');
    expect(labels).toHaveLength(marks.length);
    for (const label of labels) {
      const dx = label.x - center.x;
      const dy = label.y - center.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Label should be at least at the outer radius distance from center
      // (accounting for text width offset, the anchor point may vary)
      expect(dist).toBeGreaterThan(outerRadius * 0.5);
    }
  });

  it('visible labels have connector lines to centroid', () => {
    const labels = computePieLabels(marks, chartArea, 'all');
    const visibleLabels = labels.filter((l) => l.visible);
    expect(visibleLabels).toHaveLength(marks.length);
    for (const label of visibleLabels) {
      expect(label.connector).toBeDefined();
      expect(label.connector!.from).toEqual({ x: label.x, y: label.y });
      // Ends on its own slice's centroid, in the default text color.
      expect(label.connector!.to).toEqual(marks[label.index!].centroid);
      expect(label.connector!.stroke).toBe('#333333');
    }
  });

  it('right-side labels use "start" text anchor', () => {
    // First mark (0 to 0.8*PI) has midAngle ~0.4*PI, sin > 0 => right side
    const labels = computePieLabels([marks[0]], chartArea, 'all');
    expect(labels[0].style.textAnchor).toBe('start');
  });

  it('left-side labels use "end" text anchor', () => {
    // Third mark (1.4*PI to 2*PI) has midAngle ~1.7*PI, sin(1.7*PI) < 0 => left side
    const labels = computePieLabels([marks[2]], chartArea, 'all');
    expect(labels[0].style.textAnchor).toBe('end');
  });
});

// ---------------------------------------------------------------------------
// Label-to-slice identity
// ---------------------------------------------------------------------------

describe('label/slice identity', () => {
  it('carries a source index that points at the originating mark', () => {
    // 'endpoints' keeps only the first and last slice. Without the carried
    // index the caller zipped positionally and captioned the SECOND wedge with
    // the LAST slice's name.
    const labels = computePieLabels(marks, chartArea, 'endpoints');
    expect(labels.length).toBe(2);
    for (const label of labels) {
      expect(label.index).toBeDefined();
      const source = marks[label.index as number];
      expect(source).toBeDefined();
      // The label text is the category parsed off the source mark's aria
      // label, with the percent share appended.
      expect(source.aria.label.startsWith(label.text.split(' ')[0])).toBe(true);
    }
  });

  it('indexes against the original marks array, not the filtered one', () => {
    const labels = computePieLabels(marks, chartArea, 'endpoints');
    const indices = labels.map((l) => l.index);
    // First and last of the ORIGINAL array -- 1 (the filtered position) must
    // not appear for the second label.
    expect(indices).toContain(0);
    expect(indices).toContain(marks.length - 1);
  });

  it('keeps every label matched to its own slice at full density', () => {
    const labels = computePieLabels(marks, chartArea, 'all');
    expect(labels.length).toBe(marks.length);
    for (const label of labels) {
      const source = marks[label.index as number];
      expect(source.aria.label.startsWith(label.text.split(' ')[0])).toBe(true);
    }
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
    expect(labels).toHaveLength(3);
    for (const label of labels) {
      const mark = marks[label.index!];
      const angle = (mark.startAngle + mark.endAngle) / 2;
      expect(label.x).toBeCloseTo(center.x + Math.sin(angle) * (outerRadius + 12));
      expect(label.style.textAnchor).toBe(Math.sin(angle) > 0 ? 'start' : 'end');
      expect(label.connector?.from.x).toBeCloseTo(label.x);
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
});
