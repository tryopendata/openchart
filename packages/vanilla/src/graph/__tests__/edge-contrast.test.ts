/** The two graph renderers use the same resting opacity against the compiled surface. */
import { compileGraph } from '@opendata-ai/openchart-engine';
import { expect, it } from 'vitest';
import { restingEdgeAlpha } from '../edge-contrast';

function opacity(background: string, stroke: string) {
  const graph = compileGraph(
    {
      type: 'graph',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [{ source: 'a', target: 'b', group: 'x' }],
      encoding: { edgeColor: { field: 'group', type: 'nominal', scale: { range: [stroke] } } },
    },
    { width: 600, height: 420, theme: { colors: { background } } },
  );
  expect(graph.edges.map((edge) => edge.stroke)).toEqual([stroke]);
  return restingEdgeAlpha(graph);
}

it('applies the same resting fade to equivalent named, hex and HSL colors', () => {
  const expected = opacity('#ffffff', '#000080');
  expect(expected).toBeLessThan(1);
  expect(opacity('white', 'navy')).toBe(expected);
  expect(opacity('hsl(0,0%,100%)', 'hsl(240,100%,25.1%)')).toBe(expected);
});
it('preserves the opacity of a translucent authored edge', () => {
  expect(opacity('#ffffff', 'rgba(0,0,0,0.45)')).toBe(1);
});
