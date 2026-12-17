/**
 * Small frames (#142): the geography outranks its key.
 *
 * When the frame cannot hold both, the legend band yields first, then chrome
 * steps down (full -> compact -> hidden), the same order charts use. A map that
 * still cannot be drawn describes its data in the alt text rather than
 * claiming to be empty.
 */

import type { DesignDiagnostic } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../../compile';

// Five unit squares in a row, so the map has a wide, stable aspect ratio.
const ROW_TOPO = {
  type: 'Topology',
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({
        type: 'Polygon',
        id,
        properties: { name: id.toUpperCase() },
        arcs: [[i]],
      })),
    },
  },
  arcs: [0, 1, 2, 3, 4].map((i) => [
    [i * 2, 0],
    [2, 0],
    [0, 1],
    [-2, 0],
    [0, -1],
  ]),
};

const data = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, v: i * 10, kind: `k${i % 2}` }));

// Under 200px tall the default watermark is hidden, as on charts, so these
// sizes measure the legend against the frame alone.
const chrome = {
  title: 'Share of adults online',
  subtitle: 'Percent of adults, 2024',
  source: 'Source: Survey',
};

function choropleth(opts: { chrome?: boolean; categorical?: boolean; legend?: null } = {}) {
  return {
    type: 'map' as const,
    data,
    geo: { features: ROW_TOPO, projection: 'identity' as const },
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: opts.categorical
        ? { field: 'kind', type: 'nominal' as const }
        : {
            field: 'v',
            type: 'quantitative' as const,
            scale: { range: ['#eef', '#ccf', '#99f', '#66f', '#33f'] },
            ...(opts.legend === null ? { legend: null } : {}),
          },
    },
    ...(opts.chrome ? { chrome } : {}),
  };
}

function compile(spec: ReturnType<typeof choropleth>, width: number, height: number) {
  const diagnostics: DesignDiagnostic[] = [];
  const layout = compileGeoMap(spec, {
    width,
    height,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  return { layout, codes: diagnostics.map((d) => d.code) };
}

const SMALL = [
  [128, 80],
  [200, 125],
  [256, 160],
] as const;

describe('small choropleth frames', () => {
  it.each(SMALL)('draws the map at %ix%i, at least the 40px floor', (width, height) => {
    const { layout } = compile(choropleth(), width, height);
    expect(layout.features).toHaveLength(5);
    expect(layout.area.height).toBeGreaterThanOrEqual(40);
  });

  it.each(SMALL.slice(0, 1))('drops the legend band at %ix%i', (width, height) => {
    const { layout, codes } = compile(choropleth(), width, height);
    expect(layout.features).toHaveLength(5);
    expect(layout.area.height).toBeGreaterThan(0);
    expect(layout.continuousLegend).toBeNull();
    expect(codes).toContain('MAP_LEGEND_DROPPED');
  });

  it('drops a categorical legend band the same way', () => {
    const { layout, codes } = compile(choropleth({ categorical: true }), 128, 80);
    expect(layout.features).toHaveLength(5);
    expect(layout.categoricalLegend).toBeNull();
    expect(codes).toContain('MAP_LEGEND_DROPPED');
  });

  it('keeps the color ranges in the alt text when the legend drops', () => {
    const { layout } = compile(choropleth(), 128, 80);
    expect(layout.a11y.altText).toContain('Color ranges');
  });

  it('keeps the legend when the map still has room for it', () => {
    const { layout, codes } = compile(choropleth(), 600, 400);
    expect(layout.continuousLegend).not.toBeNull();
    expect(codes).not.toContain('MAP_LEGEND_DROPPED');
  });

  it('gives the map the whole frame, as if the legend were off', () => {
    const dropped = compile(choropleth(), 128, 80).layout;
    const noLegend = compile(choropleth({ legend: null }), 128, 80).layout;
    expect(dropped.area).toEqual(noLegend.area);
    expect(dropped.height).toBe(noLegend.height);
  });
});

describe('small choropleth frames with chrome', () => {
  it.each([
    ...SMALL,
    [320, 200],
    [400, 250],
  ] as const)('draws the map at %ix%i', (width, height) => {
    const { layout } = compile(choropleth({ chrome: true }), width, height);
    expect(layout.features).toHaveLength(5);
    expect(layout.area.height).toBeGreaterThanOrEqual(40);
  });

  it('keeps the full chrome when the map fits under it', () => {
    const { layout, codes } = compile(choropleth({ chrome: true }), 600, 400);
    expect(layout.chrome.title).toBeDefined();
    expect(layout.chrome.subtitle).toBeDefined();
    expect(codes).not.toContain('MAP_CHROME_REDUCED');
  });

  it('keeps the title over a compact frame, dropping the subtitle first', () => {
    const { layout, codes } = compile(choropleth({ chrome: true }), 400, 140);
    expect(layout.features).toHaveLength(5);
    expect(layout.chrome.title).toBeDefined();
    expect(layout.chrome.subtitle).toBeUndefined();
    expect(codes).toContain('MAP_CHROME_REDUCED');
  });
});

describe('cramped title', () => {
  it('shrinks the default title in the 100-199px range, as charts do', () => {
    const cramped = compile(choropleth({ chrome: true }), 400, 140).layout;
    const roomy = compile(choropleth({ chrome: true }), 400, 400).layout;
    expect(cramped.chrome.title!.style.fontSize).toBeLessThan(roomy.chrome.title!.style.fontSize);
  });
});

describe('a map with no room at all', () => {
  it('describes its data instead of claiming to be empty', () => {
    // 30px is less than the padding alone.
    const { layout } = compile(choropleth(), 600, 30);
    expect(layout.features).toHaveLength(0);
    expect(layout.a11y.altText).not.toBe('Empty map');
    expect(layout.a11y.altText).toContain('5 regions');
  });
});
