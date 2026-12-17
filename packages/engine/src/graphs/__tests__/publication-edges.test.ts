/** Edge paint before the canvas or 3D renderer applies interaction state. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGraph } from '../../compile';
import { publicationTheme } from '../../design/__tests__/publication-theme';

const graph = {
  type: 'graph',
  nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  edges: [
    { source: 'a', target: 'b', change: -2 },
    { source: 'b', target: 'c', change: null },
    { source: 'a', target: 'c', change: 2 },
  ],
};
const options = { width: 320, height: 400, theme: publicationTheme };
const edgeColor = { field: 'change', type: 'quantitative' };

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
