/** Composited ribbon contrast, palette pairing and author-controlled opacity. */
import { contrastRatio, isOpaqueColor } from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';
import { expect, it } from 'vitest';
import { compileSankey } from '../../compile';
import { publicationTheme } from '../../design/__tests__/publication-theme';

const flows = {
  type: 'sankey',
  data: ['A', 'B', 'C', 'D', 'E'].map((source, i) => ({ source, target: 'F', amount: i + 1 })),
  encoding: {
    source: { field: 'source', type: 'nominal' },
    target: { field: 'target', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative' },
  },
};
const frame = { width: 330, height: 420, theme: publicationTheme };

it.each([
  'light',
  'dark',
] as const)('keeps %s ribbons legible from each source through its gradient', (mode) => {
  const layout = compileSankey(flows, { ...frame, darkMode: mode === 'dark' });
  const palette = publicationTheme.colors.categorical.map((pair) => pair[mode]);
  expect(layout.nodes.map((node) => node.fill).sort()).toEqual([...palette].sort());
  const surface = layout.theme.colors.neutral.surface;
  expect(layout.links.map((link) => [link.sourceId, link.targetId, link.value])).toEqual(
    flows.data.map((row) => [row.source, row.target, row.amount]),
  );
  for (const link of layout.links) {
    expect(link.sourceColor).toBe(layout.nodes.find((node) => node.nodeId === link.sourceId)?.fill);
    expect(link.targetColor).toBe(layout.nodes.find((node) => node.nodeId === link.targetId)?.fill);
    const gradient = interpolateRgb(link.sourceColor, link.targetColor);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const paint = interpolateRgb(surface, gradient(t))(link.fillOpacity);
      expect(contrastRatio(paint, surface)).toBeGreaterThanOrEqual(3);
    }
    expect(link.fillOpacity).toBeLessThan(1);
  }
});

it('uses neutral link ink over the surface and keeps authored gridline paint and zero opacity', () => {
  const neutral = { ...flows, linkStyle: 'neutral' };
  const layout = compileSankey(neutral, frame);
  const link = layout.links[0];
  expect(isOpaqueColor(link.sourceColor)).toBe(true);
  expect(
    contrastRatio(interpolateRgb('#fff', link.sourceColor)(link.fillOpacity), '#fff'),
  ).toBeGreaterThanOrEqual(3);
  const custom = compileSankey(
    { ...neutral, theme: { colors: { gridline: '#334455' } }, linkOpacity: 0 },
    frame,
  );
  expect(custom.links.map((l) => [l.sourceColor, l.targetColor, l.fillOpacity])).toEqual(
    flows.data.map(() => ['#334455', '#334455', 0]),
  );
});

it('bounds negative link opacity and rejects nonnumeric input', () => {
  expect(compileSankey({ ...flows, linkOpacity: -1 }, frame).links[0].fillOpacity).toBe(0);
  expect(() => compileSankey({ ...flows, linkOpacity: 'bad' }, frame)).toThrow(
    'Expected number at /linkOpacity, got "bad"',
  );
});

it('distinguishes the residual bucket with legible neutral ink while conserving flow', () => {
  const spec = {
    ...flows,
    data: [
      { source: 'Large', target: 'F', amount: 95 },
      { source: 'Small', target: 'F', amount: 3 },
      { source: 'Tiny', target: 'F', amount: 2 },
    ],
    other: 0.1,
  };
  const layout = compileSankey(spec, frame);
  const other = layout.nodes.find((node) => node.label.text === 'Other')!;
  const link = layout.links.find((edge) => edge.sourceId === other.nodeId)!;
  expect([other.value, link.value, link.targetId, link.sourceColor]).toEqual([
    5,
    5,
    'F',
    layout.theme.colors.axis,
  ]);
  expect(
    contrastRatio(interpolateRgb('#fff', link.sourceColor)(link.fillOpacity), '#fff'),
  ).toBeGreaterThanOrEqual(3);
});
