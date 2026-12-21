import type { AnnotationAnchor, ChartSpec, RefLineAnnotation } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';

const base: ChartSpec = {
  mark: 'point',
  data: [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
};
const anchors: AnnotationAnchor[] = ['top', 'bottom', 'left', 'right', 'auto'];
const compile = (annotations: RefLineAnnotation[], width = 640) =>
  compileChart({ ...base, annotations }, { width, height: 600, onWarn: () => {} });
describe('authored reference label placement', () => {
  it.each(anchors)('separates horizontal end from %s side', (labelAnchor) => {
    for (const placement of ['start', 'end'] as const) {
      const layout = compile([
        { type: 'refline', y: 5, label: 'Rule', labelAnchor, labelPlacement: placement },
      ]);
      const a = layout.annotations[0];
      expect(a.label!.x).toBeCloseTo(
        placement === 'start' ? layout.area.x + 4 : layout.area.x + layout.area.width - 4,
      );
      expect(a.label!.y - a.line!.start.y).toBe(labelAnchor === 'bottom' ? 14 : -4);
      expect(a.label!.style.textAnchor).toBe(placement === 'start' ? 'start' : 'end');
    }
  });
  it.each(anchors)('separates vertical end from %s side', (labelAnchor) => {
    for (const placement of ['start', 'end'] as const) {
      const layout = compile([
        { type: 'refline', x: 5, label: 'Rule', labelAnchor, labelPlacement: placement },
      ]);
      const a = layout.annotations[0];
      expect(a.label!.y).toBeCloseTo(
        placement === 'start' ? layout.area.y + 14 : layout.area.y + layout.area.height - 4,
      );
      expect(a.label!.x - a.line!.start.x).toBe(labelAnchor === 'right' ? -4 : 4);
    }
  });
  it('reserves and wraps outside labels with deterministic lanes', () => {
    const plain = compile([]);
    const annotations: RefLineAnnotation[] = [
      {
        type: 'refline',
        id: 'a',
        y: 5,
        label: 'A very long outside horizontal label that needs wrapping',
        labelPlacement: 'outside',
      },
      {
        type: 'refline',
        id: 'b',
        y: 5.1,
        label: 'A second label at almost the same value',
        labelPlacement: 'outside',
      },
      {
        type: 'refline',
        id: 'c',
        x: 5,
        label: 'An event above the plot',
        labelPlacement: 'outside',
      },
    ];
    const layout = compile(annotations);
    expect(layout.area.width).toBeLessThan(plain.area.width);
    expect(layout.area.y).toBeGreaterThan(plain.area.y);
    const [a, b, c] = layout.annotations;
    expect(a.bounds!.x).toBeGreaterThan(layout.area.x + layout.area.width);
    expect(a.label!.lines!.length).toBeGreaterThan(1);
    expect(b.bounds!.y).toBeGreaterThanOrEqual(a.bounds!.y + a.bounds!.height);
    expect(c.bounds!.y + c.bounds!.height).toBeLessThan(layout.area.y);
    for (const item of [a, b, c]) {
      expect(item.bounds!.x).toBeGreaterThanOrEqual(0);
      expect(item.bounds!.x + item.bounds!.width).toBeLessThanOrEqual(640);
    }
    expect(c.label!.connector).toBeUndefined();
    expect(c.line!.start.y).toBeCloseTo(c.bounds!.y);
    for (const item of [a, b]) {
      expect(item.label!.connector).toBeDefined();
      expect(item.label!.background).toBe(layout.theme.colors.annotationPlate);
    }
  });
  it('keeps authored offsets pinned and reports overflow', () => {
    const warnings: string[] = [];
    const result = compileChart(
      {
        ...base,
        annotations: [
          {
            type: 'refline',
            y: 5,
            label: 'Pinned',
            labelPlacement: 'auto',
            labelOffset: { dx: 2000 },
          },
        ],
      },
      { width: 640, height: 600, onWarn: (w) => warnings.push(w) },
    );
    expect(result.annotations[0].label!.x).toBeGreaterThan(640);
    expect(warnings.some((w) => w.includes('labelOffset') && w.includes('overflow'))).toBe(true);
  });
});

it('keeps crowded outside labels inside the figure even near the bottom rule', () => {
  const result = compile(
    [0.1, 0.2, 0.3, 0.4].map((y) => ({
      type: 'refline',
      y,
      label: 'A wrapped reference description near the lower edge',
      labelPlacement: 'outside',
    })),
    390,
  );
  expect(result.annotations).toHaveLength(4);
  for (const a of result.annotations)
    expect(a.bounds!.y + a.bounds!.height).toBeLessThanOrEqual(592);
  for (let i = 1; i < result.annotations.length; i++)
    expect(result.annotations[i].bounds!.y).toBeGreaterThanOrEqual(
      result.annotations[i - 1].bounds!.y + result.annotations[i - 1].bounds!.height,
    );
});

it.each([
  [0, 'end', -6],
  [1, 'start', -6],
  [2, 'end', 15.6],
  [3, 'start', 15.6],
  [4, 'end', -6],
] as const)('tries line ends in order with %i positions blocked', async (blocked, anchor, dy) => {
  const { placeReferenceLabel } = await import('../reference-layout');
  const { heuristicMeasure } = await import('../geometry');
  const {
    area,
    annotations: [rule],
  } = compile([{ type: 'refline', y: 5, label: 'Rule' }]);
  const { start, end } = rule.line!;
  const warnings: string[] = [];
  const corners = [end, start, end, start].slice(0, blocked).map(({ x, y }, index) => ({
    kind: 'mark' as const,
    x: x - 35,
    width: 70,
    y: y + (index < 2 ? -20 : 1),
    height: 19,
  }));
  placeReferenceLabel(
    { type: 'refline', y: 5, labelPlacement: 'auto' },
    rule,
    area,
    { x: 0, y: 0, width: 640, height: 600 },
    { top: 0, right: 0, labelWidth: 160, labels: [], rows: [] },
    {},
    heuristicMeasure,
    undefined,
    (w) => warnings.push(w),
    corners,
  );
  expect(rule.label!.style.textAnchor).toBe(anchor);
  expect(rule.label!.x).toBeCloseTo(rule.line![anchor].x);
  expect(rule.label!.y).toBeCloseTo(start.y + dy);
  expect(rule.label!.connector).toBeUndefined();
  expect(rule.label!.background).toBeUndefined();
  expect(warnings).toEqual(blocked === 4 ? [expect.stringContaining('use shorter text')] : []);
});

it('keeps outside references beyond dual-axis endpoints and the right legend', async () => {
  const { compileLayer } = await import('../../compile');
  const leaf: ChartSpec = {
    ...base,
    mark: 'line',
    data: ['North', 'South'].flatMap((s, i) => [
      { x: 0, y: i + 1, s },
      { x: 10, y: i + 5, s },
    ]),
    encoding: {
      ...base.encoding,
      x: { field: 'x', type: 'ordinal' },
      color: { field: 's', type: 'nominal' },
    },
  };
  const result = compileLayer(
    {
      layer: [leaf, leaf],
      resolve: { scale: { y: 'independent' } },
      legend: { position: 'right' },
      endpointLabels: { content: 'label' },
      annotations: [
        { type: 'refline', y: 6.5, label: 'Outside reference', labelPlacement: 'outside' },
      ],
    },
    { width: 1000, height: 500 },
  );
  const box = result.annotations[0].bounds!;
  expect(box.x).toBeGreaterThanOrEqual(
    result.endpointLabels!.bounds.x + result.endpointLabels!.bounds.width,
  );
  expect(box.x).toBeGreaterThanOrEqual(result.legend.bounds.x + result.legend.bounds.width);
});

it.each([
  320, 390, 768, 1280,
])('keeps facet reference labels and leaders in their own cell at %s', (width) => {
  for (const mode of ['shared', 'independent'] as const) {
    const result = compileChart(
      {
        ...base,
        chromeLayout: 'grow',
        chrome: { title: 'Facet title', subtitle: 'Supporting subtitle' },
        data: ['A', 'B', 'C', 'D'].flatMap((group) => base.data.map((row) => ({ ...row, group }))),
        encoding: { ...base.encoding, facet: { field: 'group', type: 'nominal', columns: 2 } },
        resolve: { scale: { y: mode } },
        annotations: [
          { type: 'refline', y: 6.5, label: 'Outside reference', labelPlacement: 'outside' },
          { type: 'refline', x: 5, label: 'Event', labelPlacement: 'outside' },
        ],
      },
      { width, height: 400 },
    );
    expect(result.chrome.grownHeight).toBeCloseTo(result.dimensions.height - 400);
    expect(result.facet!.panels).toHaveLength(4);
    for (const panel of result.facet!.panels) {
      for (const tick of panel.axes.x?.ticks ?? []) {
        expect(tick.labelPosition ?? tick.position).toBeGreaterThanOrEqual(panel.area.x - 1);
        expect(tick.labelPosition ?? tick.position).toBeLessThanOrEqual(
          panel.area.x + panel.area.width,
        );
      }
      const [horizontal, vertical] = panel.annotations;
      expect(horizontal.bounds!.x).toBeGreaterThan(panel.area.x + panel.area.width);
      expect(vertical.bounds!.y + vertical.bounds!.height).toBeLessThan(panel.area.y);
      expect(vertical.bounds!.y).toBeGreaterThan(panel.header.y);
      expect(panel.annotations).toHaveLength(2);
      expect(vertical.label!.connector).toBeUndefined();
      expect(vertical.line!.start.y).toBeCloseTo(vertical.bounds!.y);
      expect(horizontal.label!.connector).toBeDefined();
      for (const annotation of panel.annotations) {
        const b = annotation.bounds!;
        expect(b.x).toBeGreaterThanOrEqual(panel.area.x);
        expect(b.y + b.height).toBeLessThanOrEqual(panel.area.y + panel.area.height);
        const leader = annotation.label!.connector;
        const from = leader?.from ?? annotation.line!.start;
        const to = leader?.to ?? annotation.line!.end;
        for (const other of result.facet!.panels.filter((p) => p !== panel)) {
          if (other.area.x > panel.area.x && other.area.y === panel.area.y) {
            expect(b.x + b.width).toBeLessThan(other.area.x);
            // Both endpoints stay on the owning side of the next panel.
            expect(from.x).toBeLessThan(other.area.x);
            expect(to.x).toBeLessThan(other.area.x);
          }
          if (other.area.y < panel.area.y) {
            expect(b.y).toBeGreaterThan(other.area.y + other.area.height);
            expect(from.y).toBeGreaterThan(other.area.y + other.area.height);
            expect(to.y).toBeGreaterThan(other.area.y + other.area.height);
          }
        }
      }
    }
  }
});

it('keeps the outside gutter above notes, footer and watermark', () => {
  const result = compileChart(
    {
      ...base,
      chrome: { title: 'References', source: 'Source', footer: 'Footer' },
      annotations: [0.1, 0.2, 0.3, 0.4].map((y) => ({
        type: 'refline',
        y,
        label: 'A wrapped reference description near the lower edge',
        labelPlacement: 'outside',
      })),
    },
    { width: 390, height: 600 },
  );
  expect(result.annotations).toHaveLength(4);
  for (const a of result.annotations) {
    expect(a.bounds!.y).toBeGreaterThanOrEqual(result.area.y);
    expect(a.bounds!.y + a.bounds!.height).toBeLessThanOrEqual(
      result.area.y + result.area.height + 0.001,
    );
  }
});

it.each([
  390, 1280,
])('keeps crowded reference leaders clear of neighboring labels at %s', async (width) => {
  const { interpolateAnnotationGeometry } = await import('../interpolate');
  for (const reverse of [false, true])
    for (const y of [0.1, 5]) {
      const annotations: RefLineAnnotation[] = [
        {
          type: 'refline',
          id: 'long',
          y,
          label: 'A longer threshold label, wrapped in the reserved right gutter',
          labelPlacement: 'outside',
        },
        {
          type: 'refline',
          id: 'short',
          y: y + 0.2,
          label: 'A nearby threshold',
          labelPlacement: 'outside',
        },
      ];
      if (reverse) annotations.reverse();
      const before = compile(annotations, width);
      const after = compile(
        annotations.map((a) => ({ ...a, y: Number(a.y) + 0.5 })),
        width,
      );
      for (const t of [0, 0.5, 1]) {
        const items = after.annotations.map((a, i) =>
          interpolateAnnotationGeometry(before.annotations[i], a, t),
        );
        expect(items).toHaveLength(2);
        for (const a of items) {
          const connector = a.label!.connector!;
          expect(connector).toBeDefined();
          expect(items).toHaveLength(2);
          for (const b of items) {
            // A straight leader's convex hull must remain in the gutter corridor,
            // including when a neighboring label is taller or a bottom sweep moves it.
            expect(Math.max(connector.from.x, connector.to.x)).toBeLessThan(b.bounds!.x - 2);
          }
          expect(
            Math.hypot(
              connector.to.x - connector.endpoint!.x,
              connector.to.y - connector.endpoint!.y,
            ),
          ).toBeCloseTo(4);
        }
      }
    }
});

describe('vertical outside reference lanes', () => {
  const series: ChartSpec = {
    mark: 'line',
    data: Array.from({ length: 20 }, (_, i) => ({
      x: `2020-01-${String(i + 1).padStart(2, '0')}`,
      y: i,
    })),
    chrome: { title: 'Title here' },
    encoding: { x: { field: 'x', type: 'temporal' }, y: { field: 'y', type: 'quantitative' } },
  };
  const label = 'A fairly long reference label spanning most of the plot';
  const rules: RefLineAnnotation[] = [4, 10, 16].map((day, i) => ({
    id: `r${i}`,
    type: 'refline',
    x: `2020-01-${String(day).padStart(2, '0')}`,
    label,
    labelPlacement: 'outside',
  }));

  it('reserves the full height of the unwrapped rows at the theme small size', () => {
    const plain = compileChart(series, { width: 600, height: 600 });
    const layout = compileChart(
      { ...series, annotations: rules },
      { width: 600, height: 600, onWarn: () => {} },
    );
    const blocks = layout.annotations.map((a) => a.label!.bounds!);
    const rendered = blocks.reduce((sum, box) => sum + box.height + 8, 8);
    expect(layout.annotations[0].label!.style.fontSize).toBe(12);
    expect(layout.area.y - plain.area.y).toBeCloseTo(rendered);
    expect(blocks).toHaveLength(3);
    for (const [index, b] of blocks.entries()) {
      expect(b.height).toBeCloseTo(15.6);
      expect(b.y).toBeCloseTo(blocks[0].y + index * (15.6 + 8));
      expect(b.y + b.height).toBeLessThanOrEqual(layout.area.y);
    }
  });

  it('never positions lanes off-canvas in a small figure', () => {
    for (const height of [300, 400]) {
      const layout = compileChart(
        { ...series, annotations: rules },
        { width: 380, height, onWarn: () => {} },
      );
      expect(layout.annotations).toHaveLength(3);
      for (const a of layout.annotations) {
        const b = a.label!.bounds!;
        expect(b.y).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height).toBeLessThanOrEqual(height);
      }
    }
  });
});

describe('partially admitted top reference lane', () => {
  it('falls labels the lane cannot hold back inside, clear of the title, with one warning', () => {
    const warnings: string[] = [];
    const layout = compileChart(
      {
        ...base,
        chrome: { title: 'Quarterly revenue', subtitle: 'Indexed to the first quarter' },
        annotations: Array.from({ length: 4 }, (_, i) => ({
          type: 'refline' as const,
          x: 1 + i,
          label: `Policy change ${i} announced in the spring`,
          labelPlacement: 'outside' as const,
        })),
      },
      { width: 640, height: 360, onWarn: (message) => warnings.push(message) },
    );
    // The lane yields before chrome: the subtitle stays.
    expect(layout.chrome.subtitle).toBeDefined();
    const titleBottom = layout.chrome.subtitle!.y + layout.chrome.subtitle!.style.fontSize;
    expect(layout.annotations).toHaveLength(4);
    const inside = layout.annotations.filter((a) => a.label!.bounds!.y >= layout.area.y);
    expect(inside.length).toBeGreaterThan(0);
    for (const annotation of layout.annotations)
      expect(annotation.label!.bounds!.y).toBeGreaterThan(titleBottom);
    expect(warnings.filter((m) => m.includes('exceed their available lane'))).toHaveLength(1);
  });
});

it('keeps a displaced average label inside the plot without a leader along the rule', () => {
  const { annotations, area } = compileChart(
    {
      mark: 'line',
      data: [1, 1, 3, 8].map((y, x) => ({ x, y })),
      encoding: {
        x: { field: 'x', type: 'ordinal' },
        y: { field: 'y', type: 'quantitative', scale: { domain: [0, 10] } },
      },
      annotations: [{ type: 'refline', y: 5.8, label: '2005–24 average' }],
    },
    { width: 700, height: 400 },
  );
  const { label, bounds } = annotations[0];
  expect(label!.style.textAnchor).toBe('start');
  expect(bounds!.x).toBeGreaterThanOrEqual(area.x);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(area.x + area.width);
  expect(bounds!.y).toBeGreaterThanOrEqual(area.y);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(area.y + area.height);
  expect(label!.connector).toBeUndefined();
});

it('flips an event near the right edge and releases its row when pinned', () => {
  const event = { type: 'refline', x: 9.8, label: 'Launch' } as const;
  const plain = compile([]);
  const {
    annotations: [automatic],
    area,
  } = compile([event]);
  expect(automatic.label!.style.textAnchor).toBe('end');
  expect(automatic.bounds!.x + automatic.bounds!.width).toBeCloseTo(automatic.line!.start.x - 6);
  expect(automatic.line!.start.y).toBeLessThan(area.y);
  const pinned = compile([
    { ...event, labelPlacement: 'outside', labelOffset: { dx: -100, dy: 20 } },
  ]);
  expect(pinned.area).toEqual(plain.area);
  const rule = pinned.annotations[0];
  expect(rule.label!.x).toBeCloseTo(rule.line!.start.x + 4 - 100);
  expect(rule.label!.y).toBeCloseTo(pinned.area.y + 14 + 20);
  expect(rule.label!.connector).toBeUndefined();
  expect(rule.label!.background).toBeUndefined();
});

it('allocates a separate row per automatic facet event, leaving bands inside', () => {
  const { facet } = compileChart(
    {
      ...base,
      data: ['A', 'B'].flatMap((group) => base.data.map((row) => ({ ...row, group }))),
      encoding: { ...base.encoding, facet: { field: 'group', type: 'nominal', columns: 2 } },
      annotations: [
        { type: 'refline', x: 2, label: 'Start' },
        { type: 'refline', x: 8, label: 'End' },
        { type: 'range', x1: 4, x2: 4.1, label: 'Phase' },
      ],
    },
    { width: 680, height: 500 },
  );
  expect(facet!.panels.map((p) => p.key)).toEqual(['A', 'B']);
  for (const panel of facet!.panels) {
    const [first, last, band] = panel.annotations;
    expect(first.bounds!.y + first.bounds!.height + 8).toBeCloseTo(last.bounds!.y);
    expect(last.bounds!.y + last.bounds!.height + 16).toBeCloseTo(panel.area.y);
    expect(band.bounds!.y).toBeGreaterThanOrEqual(panel.area.y);
  }
});
