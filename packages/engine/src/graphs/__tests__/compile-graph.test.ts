import { describe, expect, it } from 'vitest';
import { compileGraph } from '../compile-graph';
import { MAX_3D_NODES } from '../types';

// ---------------------------------------------------------------------------
// Shared fixtures
// ---------------------------------------------------------------------------

function makeBasicGraphSpec() {
  return {
    type: 'graph' as const,
    nodes: [
      { id: 'a', group: 'X', value: 10, name: 'Alice' },
      { id: 'b', group: 'X', value: 20, name: 'Bob' },
      { id: 'c', group: 'Y', value: 30, name: 'Carol' },
      { id: 'd', group: 'Y', value: 40, name: 'Dave' },
    ],
    edges: [
      { source: 'a', target: 'b', weight: 1 },
      { source: 'b', target: 'c', weight: 2 },
      { source: 'c', target: 'd', weight: 3 },
      { source: 'a', target: 'c', weight: 1 },
    ],
  };
}

function makeEncodedGraphSpec() {
  return {
    ...makeBasicGraphSpec(),
    encoding: {
      nodeSize: { field: 'value', type: 'quantitative' as const },
      nodeColor: { field: 'group', type: 'nominal' as const },
      nodeLabel: { field: 'name' },
      edgeWidth: { field: 'weight', type: 'quantitative' as const },
    },
  };
}

function makeClusteredGraphSpec() {
  return {
    ...makeBasicGraphSpec(),
    layout: {
      type: 'force' as const,
      clustering: { field: 'group' },
      chargeStrength: -200,
      linkDistance: 50,
    },
  };
}

const compileOptions = { width: 600, height: 400 };

const STROKE_IGNORED_IN_3D =
  'nodeOverrides/seedNode.style stroke and strokeWidth are not supported in 3D; they will be ignored.';

// ---------------------------------------------------------------------------
// Full pipeline tests
// ---------------------------------------------------------------------------

describe('compileGraph', () => {
  it('returns a valid GraphCompilation shape', () => {
    const result = compileGraph(makeBasicGraphSpec(), compileOptions);

    expect(result.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(result.edges.map((e) => [e.source, e.target])).toEqual([
      ['a', 'b'],
      ['b', 'c'],
      ['c', 'd'],
      ['a', 'c'],
    ]);
    // No communities and no color encoding: every node shares one fill, so no legend.
    expect(result.legend.entries).toEqual([]);
    expect(result.chrome.title).toBeUndefined();
    expect([...result.tooltipDescriptors.keys()]).toEqual(['a', 'b', 'c', 'd']);
    expect(result.a11y.altText).toContain('4 nodes');
    expect(result.theme.colors.categorical.length).toBeGreaterThan(0);
    expect(result.dimensions).toEqual({ width: 600, height: 400 });
    expect(result.simulationConfig.collisionRadius).toBeGreaterThan(0);
  });

  it('compiles correct number of nodes and edges', () => {
    const result = compileGraph(makeBasicGraphSpec(), compileOptions);

    expect(result.nodes).toHaveLength(4);
    expect(result.edges).toHaveLength(4);
  });

  it('has correct total dimensions', () => {
    const result = compileGraph(makeBasicGraphSpec(), compileOptions);

    expect(result.dimensions.width).toBe(600);
    expect(result.dimensions.height).toBe(400);
  });

  it('nodes have resolved visual properties', () => {
    const result = compileGraph(makeBasicGraphSpec(), compileOptions);

    const spec = makeBasicGraphSpec();
    expect(result.nodes.map((n) => n.id)).toEqual(spec.nodes.map((n) => n.id));
    for (const [i, node] of result.nodes.entries()) {
      // No nodeSize encoding: every node takes the 5px default radius.
      expect(node.radius).toBe(5);
      // No color encoding: every node takes the first categorical color.
      expect(node.fill).toBe(result.theme.colors.categorical[0]);
      // Knockout ring in the canvas color, not a darkened fill.
      expect(node.stroke).toBe(result.theme.colors.neutral.surface);
      expect(node.strokeWidth).toBe(1.5);
      expect(node.data).toEqual(spec.nodes[i]);
    }
  });

  it('edges have resolved visual properties', () => {
    const result = compileGraph(makeBasicGraphSpec(), compileOptions);

    const spec = makeBasicGraphSpec();
    for (const [i, edge] of result.edges.entries()) {
      expect(edge.source).toBe(spec.edges[i].source);
      expect(edge.target).toBe(spec.edges[i].target);
      // Both endpoints share one fill, so the blended edge color is that fill.
      expect(edge.stroke).toBe(result.theme.colors.categorical[0]);
      expect(edge.strokeWidth).toBe(1);
      expect(edge.style).toBe('solid');
      expect(edge.data).toEqual(spec.edges[i]);
    }
  });

  describe('with encoding', () => {
    it('applies nodeSize encoding to produce varying radii', () => {
      const result = compileGraph(makeEncodedGraphSpec(), compileOptions);

      // Square-root scale over values [10, 40] -> [3, 12]px.
      expect(result.nodes.map((n) => [n.id, n.radius])).toEqual([
        ['a', 3],
        ['b', expect.closeTo(6.727922, 6)],
        ['c', expect.closeTo(9.588457, 6)],
        ['d', 12],
      ]);
    });

    it('applies nodeColor encoding to produce varying fill colors', () => {
      const result = compileGraph(makeEncodedGraphSpec(), compileOptions);

      // No scale: the ascending domain [X, Y] takes the theme's first two categorical colors.
      const [first, second] = result.theme.colors.categorical;
      expect(first).not.toBe(second);
      expect(result.nodes.map((n) => [n.id, n.fill])).toEqual([
        ['a', first],
        ['b', first],
        ['c', second],
        ['d', second],
      ]);
    });

    it('applies nodeLabel encoding for labels', () => {
      const result = compileGraph(makeEncodedGraphSpec(), compileOptions);

      const alice = result.nodes.find((n) => n.id === 'a')!;
      expect(alice.label).toBe('Alice');
    });

    it('applies edgeWidth encoding to produce varying stroke widths', () => {
      const result = compileGraph(makeEncodedGraphSpec(), compileOptions);

      // Linear over weights [1, 3] -> [0.5, 4]px, in edge order.
      expect(result.edges.map((e) => e.strokeWidth)).toEqual([0.5, 2.25, 4, 0.5]);
    });

    it('maps edgeStyle categories to solid, dashed and dotted in ascending order', () => {
      const spec = makeBasicGraphSpec();
      const kinds = ['road', 'air', 'rail', 'air'];
      const result = compileGraph(
        {
          ...spec,
          edges: spec.edges.map((edge, i) => ({ ...edge, kind: kinds[i] })),
          encoding: { edgeStyle: { field: 'kind' } },
        },
        compileOptions,
      );

      // Ascending domain [air, rail, road] -> solid, dashed, dotted.
      expect(result.edges.map((e) => [e.data.kind, e.style])).toEqual([
        ['road', 'dotted'],
        ['air', 'solid'],
        ['rail', 'dashed'],
        ['air', 'solid'],
      ]);
    });
  });

  describe('with explicit scale domain/range', () => {
    it('uses explicit domain and range for nominal nodeColor', () => {
      const spec = {
        ...makeBasicGraphSpec(),
        encoding: {
          nodeColor: {
            field: 'group',
            type: 'nominal' as const,
            scale: {
              domain: ['X', 'Y'],
              range: ['#ff0000', '#00ff00'],
            },
          },
        },
      };
      const result = compileGraph(spec, compileOptions);

      const xNode = result.nodes.find((n) => n.data.group === 'X')!;
      const yNode = result.nodes.find((n) => n.data.group === 'Y')!;
      expect(xNode.fill).toBe('#ff0000');
      expect(yNode.fill).toBe('#00ff00');
    });

    it('explicit domain controls color ordering', () => {
      // Reversed domain order should swap colors
      const spec = {
        ...makeBasicGraphSpec(),
        encoding: {
          nodeColor: {
            field: 'group',
            type: 'nominal' as const,
            scale: {
              domain: ['Y', 'X'],
              range: ['#ff0000', '#00ff00'],
            },
          },
        },
      };
      const result = compileGraph(spec, compileOptions);

      const xNode = result.nodes.find((n) => n.data.group === 'X')!;
      const yNode = result.nodes.find((n) => n.data.group === 'Y')!;
      expect(xNode.fill).toBe('#00ff00');
      expect(yNode.fill).toBe('#ff0000');
    });
  });

  describe('with community clustering', () => {
    it('assigns communities to nodes', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      const groupXNodes = result.nodes.filter((n) => n.community === 'X');
      const groupYNodes = result.nodes.filter((n) => n.community === 'Y');
      expect(groupXNodes).toHaveLength(2);
      expect(groupYNodes).toHaveLength(2);
    });

    it('community colors override node colors', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      // Nodes in the same community should share a color
      const xNodes = result.nodes.filter((n) => n.community === 'X');
      expect(xNodes[0].fill).toBe(xNodes[1].fill);

      // Different communities should have different colors
      const yNode = result.nodes.find((n) => n.community === 'Y')!;
      expect(xNodes[0].fill).not.toBe(yNode.fill);
    });

    it('legend entries match communities', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      expect(result.legend.entries).toHaveLength(2);
      const labels = result.legend.entries.map((e) => e.label).sort();
      expect(labels).toEqual(['X', 'Y']);
    });
  });

  describe('legend', () => {
    it('is empty when there is no color encoding and no clustering', () => {
      // Every node shares one fill, so a legend would list each node label
      // against an identical swatch and communicate nothing.
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      expect(result.legend.entries).toEqual([]);
    });

    it('entries come from the nodeColor field, not node labels', () => {
      const result = compileGraph(makeEncodedGraphSpec(), compileOptions);

      const labels = result.legend.entries.map((e) => e.label).sort();
      expect(labels).toEqual(['X', 'Y']);
    });

    it('is empty when the nodeColor field has only one category', () => {
      const spec = makeEncodedGraphSpec();
      for (const node of spec.nodes) node.group = 'X';
      const result = compileGraph(spec, compileOptions);

      expect(result.legend.entries).toEqual([]);
    });
  });

  describe('tooltips', () => {
    it('generates tooltip descriptors for each node', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      expect(result.tooltipDescriptors.size).toBe(4);
      expect(result.tooltipDescriptors.has('a')).toBe(true);
      expect(result.tooltipDescriptors.has('b')).toBe(true);
      expect(result.tooltipDescriptors.has('c')).toBe(true);
      expect(result.tooltipDescriptors.has('d')).toBe(true);
    });

    it('tooltip has a title and data fields', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      const tooltip = result.tooltipDescriptors.get('a')!;
      // No nodeLabel encoding: the label (and so the title) is the node id.
      expect(tooltip.title).toBe('a');
      expect(tooltip.fields.map((f) => [f.label, f.value])).toEqual([
        ['group', 'X'],
        ['value', '10'],
        ['name', 'Alice'],
      ]);
    });

    it('tooltip includes community when clustering is active', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      const tooltip = result.tooltipDescriptors.get('a')!;
      const communityField = tooltip.fields.find((f) => f.label === 'Community');
      expect(communityField).toBeDefined();
      expect(communityField!.value).toBe('X');
    });
  });

  describe('a11y', () => {
    it('generates descriptive alt text', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      expect(result.a11y.altText).toContain('4 nodes');
      expect(result.a11y.altText).toContain('4 edges');
    });

    it('alt text mentions communities when clustering is active', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      expect(result.a11y.altText).toContain('communities');
    });

    it('has a data table fallback', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      // id, community (none without clustering), label (the id without nodeLabel).
      expect(result.a11y.dataTableFallback).toEqual([
        ['a', '', 'a'],
        ['b', '', 'b'],
        ['c', '', 'c'],
        ['d', '', 'd'],
      ]);
    });

    it('is keyboard navigable when nodes exist', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      expect(result.a11y.keyboardNavigable).toBe(true);
    });
  });

  describe('simulationConfig', () => {
    it('reflects default layout parameters', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      expect(result.simulationConfig.chargeStrength).toBe(-300);
      expect(result.simulationConfig.linkDistance).toBe(30);
      expect(result.simulationConfig.alphaDecay).toBeCloseTo(0.0228);
      expect(result.simulationConfig.velocityDecay).toBeCloseTo(0.4);
    });

    it('reflects custom layout parameters', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      expect(result.simulationConfig.chargeStrength).toBe(-200);
      expect(result.simulationConfig.linkDistance).toBe(50);
    });

    it('includes clustering config when set', () => {
      const result = compileGraph(makeClusteredGraphSpec(), compileOptions);

      expect(result.simulationConfig.clustering).not.toBeNull();
      expect(result.simulationConfig.clustering!.field).toBe('group');
    });

    it('clustering is null when not set', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      expect(result.simulationConfig.clustering).toBeNull();
    });

    it('collision radius accounts for max node radius', () => {
      const result = compileGraph(makeBasicGraphSpec(), compileOptions);

      const maxRadius = Math.max(...result.nodes.map((n) => n.radius));
      expect(result.simulationConfig.collisionRadius).toBe(maxRadius + 2);
    });
  });

  describe('chrome', () => {
    it('resolves chrome text elements', () => {
      const spec = {
        ...makeBasicGraphSpec(),
        chrome: {
          title: 'Network Graph',
          source: 'Test Data',
        },
      };
      const result = compileGraph(spec, compileOptions);

      expect(result.chrome.title!.text).toBe('Network Graph');
      expect(result.chrome.source!.text).toBe('Test Data');
    });
  });

  describe('dark mode', () => {
    it('applies dark mode theme when option is set', () => {
      const result = compileGraph(makeBasicGraphSpec(), { ...compileOptions, darkMode: true });

      expect(result.theme.isDark).toBe(true);
    });
  });

  describe('seedNode', () => {
    it('gives the seed a ring and an always-on label', () => {
      const result = compileGraph({ ...makeBasicGraphSpec(), seedNode: 'a' }, compileOptions);

      const seed = result.nodes.find((n) => n.id === 'a')!;
      expect(seed.stroke).toBe(result.theme.colors.text);
      expect(seed.strokeWidth).toBe(2);
      expect(seed.labelPriority).toBe(Number.POSITIVE_INFINITY);

      const other = result.nodes.find((n) => n.id === 'b')!;
      expect(other.strokeWidth).not.toBe(2);
      expect(other.labelPriority).not.toBe(Number.POSITIVE_INFINITY);
    });

    it('does not force a radius, so nodeSize still wins', () => {
      const withSeed = compileGraph({ ...makeEncodedGraphSpec(), seedNode: 'a' }, compileOptions);
      const withoutSeed = compileGraph(makeEncodedGraphSpec(), compileOptions);

      expect(withSeed.nodes.find((n) => n.id === 'a')!.radius).toBe(
        withoutSeed.nodes.find((n) => n.id === 'a')!.radius,
      );
    });

    it('applies seedNode.style over the seed defaults', () => {
      const result = compileGraph(
        { ...makeBasicGraphSpec(), seedNode: { id: 'a', style: { radius: 20, stroke: '#f00' } } },
        compileOptions,
      );

      const seed = result.nodes.find((n) => n.id === 'a')!;
      expect(seed.radius).toBe(20);
      expect(seed.stroke).toBe('#f00');
      // Untouched by style, so the seed default stands.
      expect(seed.strokeWidth).toBe(2);
    });

    it('lets an explicit nodeOverrides entry beat seedNode.style', () => {
      const result = compileGraph(
        {
          ...makeBasicGraphSpec(),
          seedNode: { id: 'a', style: { stroke: '#f00', strokeWidth: 8 } },
          nodeOverrides: { a: { stroke: '#0f0' } },
        },
        compileOptions,
      );

      const seed = result.nodes.find((n) => n.id === 'a')!;
      expect(seed.stroke).toBe('#0f0');
      // Not present on the override, so seedNode.style still applies.
      expect(seed.strokeWidth).toBe(8);
    });

    it('does not let an explicit undefined in nodeOverrides clobber a seed default', () => {
      const result = compileGraph(
        {
          ...makeBasicGraphSpec(),
          seedNode: 'a',
          nodeOverrides: { a: { alwaysShowLabel: undefined, stroke: undefined } },
        },
        compileOptions,
      );

      const seed = result.nodes.find((n) => n.id === 'a')!;
      expect(seed.labelPriority).toBe(Number.POSITIVE_INFINITY);
      expect(seed.stroke).toBe(result.theme.colors.text);
    });

    it('publishes seedNodeIds', () => {
      expect(compileGraph(makeBasicGraphSpec(), compileOptions).seedNodeIds).toEqual([]);
      expect(
        compileGraph({ ...makeBasicGraphSpec(), seedNode: 'a' }, compileOptions).seedNodeIds,
      ).toEqual(['a']);
      expect(
        compileGraph({ ...makeBasicGraphSpec(), seedNode: { id: 'c' } }, compileOptions)
          .seedNodeIds,
      ).toEqual(['c']);
    });

    it('warns and no-ops for an unknown seed id instead of throwing', () => {
      const warnings: string[] = [];
      const result = compileGraph(
        { ...makeBasicGraphSpec(), seedNode: 'nope' },
        {
          ...compileOptions,
          onWarn: (m: string) => warnings.push(m),
        },
      );

      expect(result.seedNodeIds).toEqual([]);
      expect(warnings).toEqual(['seedNode "nope" does not match any node id; it will be ignored.']);
    });
  });

  describe('dimensions', () => {
    function warnCollector() {
      const warnings: string[] = [];
      return { warnings, options: { ...compileOptions, onWarn: (m: string) => warnings.push(m) } };
    }

    function bigSpec(nodeCount: number) {
      return {
        type: 'graph' as const,
        nodes: Array.from({ length: nodeCount }, (_, i) => ({ id: `n${i}` })),
        edges: [{ source: 'n0', target: 'n1' }],
        dimensions: 3 as const,
      };
    }

    it('defaults to 2 when omitted', () => {
      expect(compileGraph(makeBasicGraphSpec(), compileOptions).numDimensions).toBe(2);
    });

    it('carries an explicit 2 and 3 through', () => {
      expect(
        compileGraph({ ...makeBasicGraphSpec(), dimensions: 2 }, compileOptions).numDimensions,
      ).toBe(2);
      expect(
        compileGraph({ ...makeBasicGraphSpec(), dimensions: 3 }, compileOptions).numDimensions,
      ).toBe(3);
    });

    it('throws for a value other than 2 or 3', () => {
      expect(() =>
        compileGraph({ ...makeBasicGraphSpec(), dimensions: 4 }, compileOptions),
      ).toThrow(/graph "dimensions" must be 2 or 3/);
      expect(() =>
        compileGraph({ ...makeBasicGraphSpec(), dimensions: '3' }, compileOptions),
      ).toThrow(/graph "dimensions" must be 2 or 3/);
    });

    it('falls back to 2D with a warning above MAX_3D_NODES', () => {
      const { warnings, options } = warnCollector();
      const result = compileGraph(bigSpec(MAX_3D_NODES + 1), options);

      expect(result.numDimensions).toBe(2);
      const warning = warnings.find((w) => w.includes(String(MAX_3D_NODES)));
      expect(warning).toBeDefined();
      expect(warning).toContain(String(MAX_3D_NODES + 1));
    });

    it('stays 3D at exactly MAX_3D_NODES', () => {
      const { warnings, options } = warnCollector();
      expect(compileGraph(bigSpec(MAX_3D_NODES), options).numDimensions).toBe(3);
      expect(warnings.filter((w) => w.includes(String(MAX_3D_NODES)))).toEqual([]);
    });

    it('warns for cursorRepulsion and springyDrag in 3D', () => {
      const { warnings, options } = warnCollector();
      compileGraph(
        {
          ...makeBasicGraphSpec(),
          dimensions: 3,
          interaction: { cursorRepulsion: true, springyDrag: true },
        },
        options,
      );

      expect(warnings).toEqual([
        'interaction.cursorRepulsion is not supported in 3D; it will be ignored.',
        'interaction.springyDrag is not supported in 3D; it will be ignored.',
      ]);
    });

    // radial/hierarchical never reach the 3D gate: spec validation rejects any
    // layout.type but 'force' first, in 2D and 3D alike.
    it('rejects radial and hierarchical layouts before the 3D gate', () => {
      for (const type of ['radial', 'hierarchical'] as const) {
        expect(() =>
          compileGraph(
            { ...makeBasicGraphSpec(), dimensions: 3, layout: { type } },
            compileOptions,
          ),
        ).toThrow(/layout.type/);
      }
    });

    it('emits one warning covering every stroke/strokeWidth override in 3D', () => {
      const { warnings, options } = warnCollector();
      compileGraph(
        {
          ...makeBasicGraphSpec(),
          dimensions: 3,
          nodeOverrides: { a: { stroke: '#f00' }, b: { strokeWidth: 4 } },
        },
        options,
      );

      expect(warnings).toEqual([STROKE_IGNORED_IN_3D]);
    });

    // seedNode.style is merged into the node overrides, so a stroke set only
    // there is just as ignored in 3D and has to warn.
    it('covers a stroke set only on seedNode.style, still as one warning', () => {
      const { warnings, options } = warnCollector();
      compileGraph(
        {
          ...makeBasicGraphSpec(),
          dimensions: 3,
          seedNode: { id: 'a', style: { stroke: '#f00' } },
          nodeOverrides: { b: { strokeWidth: 4 } },
        },
        options,
      );

      expect(warnings).toEqual([STROKE_IGNORED_IN_3D]);
    });

    it('warns when seedNode.style is the only stroke source', () => {
      const { warnings, options } = warnCollector();
      compileGraph(
        {
          ...makeBasicGraphSpec(),
          dimensions: 3,
          seedNode: { id: 'a', style: { strokeWidth: 3 } },
        },
        options,
      );

      expect(warnings).toEqual([STROKE_IGNORED_IN_3D]);
    });

    it('does not warn about unsupported options in 2D', () => {
      const { warnings, options } = warnCollector();
      compileGraph(
        {
          ...makeBasicGraphSpec(),
          interaction: { cursorRepulsion: true, springyDrag: true },
          nodeOverrides: { a: { stroke: '#f00' } },
        },
        options,
      );

      expect(warnings).toEqual([]);
    });
  });

  describe('error handling', () => {
    it('throws for non-graph specs', () => {
      const chartSpec = {
        mark: 'point' as const,
        data: [{ x: 1, y: 2 }],
        encoding: {
          x: { field: 'x', type: 'quantitative' as const },
          y: { field: 'y', type: 'quantitative' as const },
        },
      };

      expect(() => compileGraph(chartSpec, compileOptions)).toThrow(
        /compileGraph received a non-graph spec/,
      );
    });

    it('throws for invalid specs', () => {
      const spec = makeBasicGraphSpec();
      const edges = [...spec.edges, { source: 'd', target: 'z' }];

      expect(() => compileGraph({ ...spec, edges }, compileOptions)).toThrow(
        'Invalid spec:\n/edges/4/target: Spec error: edges[4].target "z" does not reference an existing node id',
      );
    });
  });
});
