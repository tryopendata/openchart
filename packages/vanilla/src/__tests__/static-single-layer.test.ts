import { expect, it } from 'vitest';
import { renderStaticSVG } from '../static';

it('renders both panels through a one-leaf layer wrapper', () => {
  const spec = {
    data: [
      { x: 'East', y: 2 },
      { x: 'West', y: 3 },
    ],
    mark: 'point',
    encoding: {
      x: { field: 'x', type: 'nominal' },
      y: { field: 'y', type: 'quantitative' },
      facet: { field: 'x', type: 'nominal' },
    },
  } as const;
  const options = { width: 600, height: 380, idPrefix: 'same' };
  const draw = (document: unknown) =>
    renderStaticSVG(document as Parameters<typeof renderStaticSVG>[0], options);
  const svg = draw(spec);
  expect(svg).toContain('East');
  expect(svg).toContain('West');
  expect(draw({ layer: [spec] })).toBe(svg);
});
