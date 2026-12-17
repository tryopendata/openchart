/** Contrast of displayed points on the resolved surface at the density threshold. */
import { contrastRatio } from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';
import { expect, it } from 'vitest';
import { compileChart } from '../../../compile';
import { publicationTheme } from '../../../design/__tests__/publication-theme';

const points = Array.from({ length: 200 }, (_, x) => ({ x, y: x % 10, group: 'ABCDEF'[x % 6] }));
const encoding = {
  x: { field: 'x', type: 'quantitative' },
  y: { field: 'y', type: 'quantitative' },
};
const frame = { width: 320, height: 360, theme: publicationTheme };

function scatter(mark: unknown, darkMode = false, rows = points) {
  return compileChart({ mark, data: rows, encoding }, { ...frame, darkMode }).marks.filter(
    (m) => m.type === 'point',
  );
}

it('raises dense blue only on the surface where it is faint', () => {
  const styles = (dark: boolean, rows = points) =>
    scatter('point', dark, rows).map((m) => [m.fill, m.fillOpacity, m.stroke, m.strokeWidth]);
  expect(styles(false)).toEqual(points.map(() => ['#0066a7', 0.72, '#ffffff', 1.5]));
  expect(styles(true)).toEqual(points.map(() => ['#75c2f2', 0.6, '#09090b', 1.5]));
  const sparse = points.slice(1);
  expect(styles(false, sparse)).toEqual(sparse.map(() => ['#0066a7', 0.85, '#ffffff', 1.5]));
});

it.each([
  'light',
  'dark',
] as const)('keeps strong %s categories translucent and clears 3 on weak ones', (mode) => {
  const layout = compileChart(
    {
      mark: 'point',
      data: points,
      encoding: { ...encoding, color: { field: 'group', type: 'nominal' } },
    },
    { ...frame, darkMode: mode === 'dark' },
  );
  const surface = layout.theme.colors.neutral.surface;
  const dots = layout.marks.filter((m) => m.type === 'point');
  expect(dots.map((m) => m.fill)).toEqual(
    points.map(({ x }) => publicationTheme.colors.categorical[x % 6][mode]),
  );
  for (const dot of dots) {
    const mix = interpolateRgb(surface, String(dot.fill));
    if (contrastRatio(mix(0.6), surface) >= 3) expect(dot.fillOpacity).toBe(0.6);
    expect(contrastRatio(mix(dot.fillOpacity!), surface)).toBeGreaterThanOrEqual(3);
    expect(dot.fillOpacity).toBeLessThan(0.85);
  }
});

it('respects zero, explicit fill alpha, translucent paint and constant fill', () => {
  const style = (opts: object) => {
    const dot = scatter({ type: 'point', ...opts })[0];
    return [dot.fill, dot.fillOpacity];
  };
  expect([
    style({ opacity: 0 }),
    style({ fillOpacity: 0.23 }),
    style({ fill: 'rgba(55, 66, 77, 0.4)' }),
    style({ fill: '#aaccee' }),
  ]).toEqual([
    ['#0066a7', 0],
    ['#0066a7', 0.23],
    ['rgba(55, 66, 77, 0.4)', 0.6],
    ['#aaccee', 0.6],
  ]);
});

it('bounds finite point alpha and rejects a nonnumeric value at the authored field', () => {
  expect(scatter({ type: 'point', opacity: 2 })[0].fillOpacity).toBe(1);
  expect(() => scatter({ type: 'point', opacity: 'bad' })).toThrow(
    'Expected number at /mark/opacity, got "bad"',
  );
});

it('measures the known surface without remapping an explicit color range', () => {
  const input = { data: points, encoding, mark: 'point' };
  const theme = { colors: { ...publicationTheme.colors, background: '#cccccc' } };
  const ranged = {
    ...encoding,
    color: { field: 'group', type: 'nominal', scale: { range: ['#0066a7'] } },
  };
  const point = (spec: unknown) =>
    compileChart(spec, { ...frame, theme }).marks.find((m) => m.type === 'point')!;
  const automatic = point(input);
  expect([automatic.fill, automatic.stroke, automatic.fillOpacity]).toEqual([
    '#0066a7',
    '#cccccc',
    0.84,
  ]);
  expect(point({ ...input, encoding: ranged }).fillOpacity).toBe(0.6);
  expect(point({ ...input, mark: { type: 'point', fill: '#0066a7' } }).fillOpacity).toBe(0.6);
});

it('falls back after an empty option palette and still checks the rendered ink', () => {
  const issues: string[] = [];
  const input = { data: points, encoding, mark: 'point' };
  const layout = compileChart(input, {
    ...frame,
    theme: { colors: { categorical: [] } },
    onDiagnostic(issue) {
      if (issue.severity === 'warning') issues.push(`${issue.code} ${issue.path}`);
    },
  });
  expect(issues).toEqual(['theme.invalid-override /options/theme/colors/categorical']);
  const point = layout.marks.find((m) => m.type === 'point')!;
  expect(point.fill).toBe(layout.theme.colors.categorical[0]);
  const paint = interpolateRgb('#fff', String(point.fill))(point.fillOpacity!);
  expect(contrastRatio(paint, '#fff')).toBeGreaterThanOrEqual(3);
});
