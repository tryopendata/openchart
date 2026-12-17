/** Edge paint before the canvas or 3D renderer applies interaction state. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGraph } from '../../compile';
import { publicationTheme } from '../../design/__tests__/publication-theme';
import { resolveEdgeVisuals } from '../encoding';

const graph = {
  type: 'graph',
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  edges: [
    { source: 'a', target: 'b', change: -2 },
    { source: 'b', target: 'c', change: null },
    { source: 'a', target: 'c', change: 2 },
  ],
};
const options = { width: 320, height: 400 };
const edgeColor = { field: 'change', type: 'quantitative' } as const;

it.each([
  'light',
  'dark',
] as const)('keeps signed %s edge colors distinct from missing observations in both dimensions', (mode) => {
  for (const dimensions of [2, 3]) {
    const layout = compileGraph(
      { ...graph, dimensions, encoding: { edgeColor } },
      { ...options, darkMode: mode === 'dark' },
    );
    expect(layout.numDimensions).toBe(dimensions);
    const [loss, missing, gain] = layout.edges;
    expect(missing.stroke).toBe(layout.theme.colors.axis);
    expect(new Set([loss.stroke, gain.stroke])).not.toContain(missing.stroke);
    expect(loss.stroke).not.toBe(gain.stroke);
    for (const edge of layout.edges)
      expect(
        contrastRatio(edge.stroke, layout.theme.colors.neutral.surface),
      ).toBeGreaterThanOrEqual(3);
  }
});

it.each([false, true])('keeps the publisher’s selected blue stops (dark: %s)', (darkMode) => {
  const { edges } = compileGraph(
    { ...graph, encoding: { edgeColor } },
    { ...options, theme: publicationTheme, darkMode },
  );
  expect(edges.map((edge) => edge.stroke)).toEqual(
    darkMode
      ? ['rgb(212, 233, 245)', '#a1a1aa', 'rgb(29, 101, 145)']
      : ['rgb(226, 239, 245)', '#71717a', 'rgb(8, 69, 110)'],
  );
});

it('keeps a replacement ramp even when the spec omits its name', () => {
  const { edges } = compileGraph(
    {
      ...graph,
      theme: { colors: { sequential: { blue: ['#fafafa', '#123456'] } } },
      encoding: { edgeColor },
    },
    options,
  );
  expect(edges.map((edge) => edge.stroke)).toEqual([
    'rgb(250, 250, 250)',
    '#71717a',
    'rgb(18, 52, 86)',
  ]);
});

it('adjusts the default against the host surface when only a different ramp was authored', () => {
  const { edges } = compileGraph(
    { ...graph, encoding: { edgeColor } },
    {
      ...options,
      hostTheme: { '--oc-bg': '#333333', '--oc-text-muted': '#eeeeee' },
      theme: { colors: { sequential: { ocean: ['#eeffff', '#003344'] } } },
    },
  );
  expect(edges[1].stroke).toBe('#eeeeee');
  for (const edge of edges) expect(contrastRatio(edge.stroke, '#333333')).toBeGreaterThanOrEqual(3);
});

it('keeps the endpoints of an explicitly selected built-in ramp', () => {
  const { edges, theme } = compileGraph(
    { ...graph, encoding: { edgeColor } },
    { ...options, theme: { colors: { defaultSequential: 'green' } } },
  );
  expect(edges.map((edge) => edge.stroke)).toEqual([
    'rgb(229, 245, 224)',
    theme.colors.axis,
    'rgb(0, 109, 44)',
  ]);
});

it.each([
  false,
  true,
])('adapts publication blue as a future built-in ramp (dark: %s)', (darkMode) => {
  // Supply the candidate stops in the base palette, with no authored selection.
  const { theme } = compileGraph(graph, { ...options, darkMode });
  const blue = publicationTheme.colors.sequential.blue.map((pair) =>
    darkMode ? pair.dark : pair.light,
  );
  const edges = resolveEdgeVisuals(
    graph.edges,
    { edgeColor },
    {
      ...theme,
      colors: { ...theme.colors, sequential: { blue }, defaultSequential: 'blue' },
    },
  );
  expect(edges.map((edge) => edge.stroke)).toEqual(
    darkMode
      ? ['rgb(212, 233, 245)', '#a1a1aa', 'rgb(29, 101, 145)']
      : ['rgb(142, 150, 154)', '#71717a', 'rgb(8, 69, 110)'],
  );
  for (const edge of edges)
    expect(contrastRatio(edge.stroke, theme.colors.neutral.surface)).toBeGreaterThanOrEqual(3);
});

it('preserves an authored translucent edge range, dash distinctions and a missing value', () => {
  const layout = compileGraph(
    {
      ...graph,
      encoding: {
        edgeColor: { ...edgeColor, scale: { range: ['rgba(255, 0, 0, 0.2)', '#0000ff'] } },
        edgeStyle: { field: 'source' },
      },
    },
    options,
  );
  expect(layout.edges.map((e) => [e.stroke, e.style])).toEqual([
    ['rgba(255, 0, 0, 0.2)', 'solid'],
    ['#71717a', 'dashed'],
    ['rgb(0, 0, 255)', 'solid'],
  ]);
});
