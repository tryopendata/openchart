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
it('shows each regional total once in the static SVG labels', () => {
  const data = [
    { region: 'West', v: 42000 },
    { region: 'West', v: 38000 },
    { region: 'East', v: 55000 },
    { region: 'East', v: 48000 },
    { region: 'Central', v: 31000 },
    { region: 'Central', v: 29000 },
  ];
  const encoding = {
    x: { field: 'v', type: 'quantitative', aggregate: 'sum' },
    y: { field: 'region', type: 'nominal' },
  };
  const input = { data: { values: data }, encoding, layer: [{ layer: [{ mark: 'bar' }] }] };
  const svg = renderStaticSVG(input as unknown as Parameters<typeof renderStaticSVG>[0], {
    width: 660,
    height: 420,
  });
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(
    [...root.querySelectorAll('.oc-mark-rect')].map((node) => node.getAttribute('data-series')),
  ).toEqual(['West', 'East', 'Central']);
  expect([...root.querySelectorAll('.oc-mark-label')].map((node) => node.textContent)).toEqual([
    '80k',
    '103k',
    '60k',
  ]);
  expect(root.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(
    'Bar chart (3 data points)',
  );
});
