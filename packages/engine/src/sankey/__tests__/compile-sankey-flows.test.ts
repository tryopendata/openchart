/** compileSankey: Other bucketing and finite flow geometry. */
import { describe, expect, it } from 'vitest';
import { compileSankey } from '../../compile';
import { basicSpec, defaultOptions } from './sankey.test-support';

describe('sankey other bucketing', () => {
  const longTail = {
    type: 'sankey' as const,
    data: [
      { from: 'Big', to: 'Sink', amount: 900 },
      { from: 'Small1', to: 'Sink', amount: 10 },
      { from: 'Small2', to: 'Sink', amount: 10 },
      { from: 'Small3', to: 'Sink', amount: 10 },
    ],
    encoding: {
      source: { field: 'from', type: 'nominal' as const },
      target: { field: 'to', type: 'nominal' as const },
      value: { field: 'amount', type: 'quantitative' as const },
    },
  };

  const totalFlow = (result: ReturnType<typeof compileSankey>) =>
    result.links.reduce((sum, l) => sum + l.value, 0);

  it('is off by default: every node in the data is drawn', () => {
    const result = compileSankey(longTail, defaultOptions);
    expect(result.nodes.map((n) => n.nodeId).sort()).toEqual([
      'Big',
      'Sink',
      'Small1',
      'Small2',
      'Small3',
    ]);
  });

  it('merges sub-threshold nodes per column and preserves total flow', () => {
    const before = compileSankey(longTail, defaultOptions);
    const after = compileSankey({ ...longTail, other: 0.05 }, defaultOptions);

    const labels = after.nodes.map((n) => n.label.text).sort();
    expect(labels).toEqual(['Big', 'Other', 'Sink']);
    expect(totalFlow(after)).toBe(totalFlow(before));

    const other = after.nodes.find((n) => n.label.text === 'Other')!;
    expect(other.value).toBe(30);
    expect(other.data.merged).toEqual(['Small1', 'Small2', 'Small3']);
  });

  it('accepts a custom label', () => {
    const after = compileSankey(
      { ...longTail, other: { threshold: 0.05, label: 'All others' } },
      defaultOptions,
    );
    expect(after.nodes.some((n) => n.label.text === 'All others')).toBe(true);
  });

  it('leaves a column with a single small node alone', () => {
    const oneSmall = {
      ...longTail,
      data: [
        { from: 'Big', to: 'Sink', amount: 900 },
        { from: 'Small1', to: 'Sink', amount: 10 },
      ],
    };
    const after = compileSankey({ ...oneSmall, other: 0.05 }, defaultOptions);
    expect(after.nodes.map((n) => n.nodeId).sort()).toEqual(['Big', 'Sink', 'Small1']);
  });
});

describe('Sankey finite flow geometry', () => {
  it.each([
    null,
    undefined,
    '',
    '  ',
    false,
    true,
    NaN,
    Infinity,
    -Infinity,
    'Infinity',
    'bad',
    -10,
    0,
    '0',
  ])('returns an empty finite figure with an actionable warning for %s flow', (amount) => {
    const warnings: string[] = [];
    const layout = compileSankey(
      { ...basicSpec, data: [{ from: 'A', to: 'B', amount }] },
      {
        ...defaultOptions,
        onWarn: (message) => warnings.push(message),
      },
    );
    expect(layout.nodes).toEqual([]);
    expect(layout.links).toEqual([]);
    expect(Object.values(layout.area).every(Number.isFinite)).toBe(true);
    expect(layout.a11y.keyboardNavigable).toBe(false);
    expect(warnings.join(' ')).toContain('positive finite');
    expect(warnings.join(' ')).toContain('amount');
  });

  it('retains measured flows and original rows while excluding invalid flow nodes and legends', () => {
    const validRows = [
      { from: 'A', to: 'B', amount: ' 10 ', group: 'Measured' },
      { from: 'B', to: 'C', amount: 10, group: 'Measured' },
    ];
    const invalidRows = [null, '', false, Infinity, -1, 0].map((amount, index) => ({
      from: `invalid-${index}`,
      to: 'C',
      amount,
      group: 'Missing',
    }));
    const layout = compileSankey(
      {
        ...basicSpec,
        data: [...validRows, ...invalidRows],
        encoding: { ...basicSpec.encoding, color: { field: 'group', type: 'nominal' } },
      },
      { ...defaultOptions, onWarn: () => {} },
    );
    expect(layout.nodes.map((node) => node.nodeId).sort()).toEqual(['A', 'B', 'C']);
    expect(layout.links).toHaveLength(2);
    for (const link of layout.links) {
      expect(link.path).not.toMatch(/NaN|Infinity/);
      expect(link.value).toBe(10);
    }
    for (const node of layout.nodes) {
      expect([node.x, node.y, node.width, node.height].every(Number.isFinite)).toBe(true);
    }
    expect(JSON.stringify(layout.legend)).not.toContain('Missing');
    expect(validRows[0].amount).toBe(' 10 ');
  });
});

// ---------------------------------------------------------------------------
// Labels on the flow at narrow widths
// ---------------------------------------------------------------------------
