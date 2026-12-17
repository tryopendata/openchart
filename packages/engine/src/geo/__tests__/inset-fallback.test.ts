import type { DesignDiagnostic, GeoMapLayout, GeoMapSpec } from '@opendata-ai/openchart-core';
import atlas from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { compileGeoMap } from '../compile-geo-map';

// The Puerto Rico recipe from docs/maps.md, as reported in #184.
function puertoRicoSpec(
  overrides: { width?: number; title?: string; legend?: GeoMapSpec['legend'] } = {},
): GeoMapSpec {
  return {
    type: 'map',
    ...(overrides.title ? { chrome: { title: overrides.title } } : {}),
    ...(overrides.legend ? { legend: overrides.legend } : {}),
    geo: {
      features: atlas as unknown as GeoMapSpec['geo']['features'],
      objectKey: 'states',
      projection: 'albersUsa',
      insets: [
        {
          id: 'pr',
          label: 'Puerto Rico',
          featureIds: ['72'],
          placement: 'bottom-right',
          width: overrides.width ?? 120,
          projection: 'mercator',
        },
      ],
    },
    data: [
      { id: '06', v: 1 },
      { id: '48', v: 2 },
      { id: '72', v: 3 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'v', type: 'quantitative' },
    },
  } as GeoMapSpec;
}

function compile(spec: GeoMapSpec, width: number, height: number) {
  const diagnostics: DesignDiagnostic[] = [];
  const layout = compileGeoMap(spec, {
    width,
    height,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  return { layout, diagnostics };
}

const insetWarnings = (layout: GeoMapLayout) =>
  layout.warnings?.filter((w) => w.code.startsWith('GEO_INSET_')) ?? [];

/** Every drawn inset must sit inside the map area, below the root viewport. */
function expectInsetsInsideFrame(layout: GeoMapLayout) {
  const [root, ...insets] = layout.views ?? [];
  for (const inset of insets) {
    expect(inset.frame.x).toBeGreaterThanOrEqual(0);
    expect(inset.frame.x + inset.frame.width).toBeLessThanOrEqual(layout.area.width + 0.5);
    expect(inset.frame.y).toBeGreaterThanOrEqual(root.viewport.y + root.viewport.height);
    expect(inset.label!.width).toBeLessThanOrEqual(inset.frame.width);
  }
}

describe('map insets on short charts (#184)', () => {
  it('keeps the authored inset unchanged when it fits', () => {
    const { layout, diagnostics } = compile(puertoRicoSpec(), 640, 420);
    expect(layout.views?.map((view) => view.viewId)).toEqual(['root', 'pr']);
    expect(layout.views![1].frame.width).toBe(120);
    expect(insetWarnings(layout)).toEqual([]);
    expect(diagnostics.filter((d) => d.code.startsWith('GEO_INSET_'))).toEqual([]);
  });

  // The 120px inset fits on the two tallest frames; every shorter frame drops it whole.
  // Scaling an inset down instead is covered in views-compile.
  const outcomes = {
    kept: {
      views: ['root', 'pr'],
      insetWidths: [120],
      warnings: [],
      diagnostics: [],
    },
    dropped: {
      views: ['root'],
      insetWidths: [],
      warnings: [
        expect.objectContaining({
          code: 'GEO_INSET_DROPPED',
          context: { id: 'pr', featureIds: ['72'], pointRows: 0 },
        }),
      ],
      diagnostics: [expect.objectContaining({ code: 'GEO_INSET_DROPPED', path: '/geo/insets/0' })],
    },
  };
  for (const title of [undefined, 'Where the money went']) {
    for (const [width, height, outcome] of [
      [640, 420, 'kept'],
      [640, 360, 'dropped'],
      [375, 400, 'kept'],
      [375, 300, 'dropped'],
      [320, 260, 'dropped'],
    ] as const) {
      it(`compiles at ${width}x${height}${title ? ' with a title' : ''}`, () => {
        const { layout, diagnostics } = compile(puertoRicoSpec({ title }), width, height);
        const expected = outcomes[outcome];
        expect(layout.views?.map((view) => view.viewId)).toEqual(expected.views);
        expect(layout.views!.slice(1).map((view) => view.frame.width)).toEqual(
          expected.insetWidths,
        );
        expectInsetsInsideFrame(layout);
        expect(insetWarnings(layout)).toEqual(expected.warnings);
        expect(diagnostics.filter((d) => d.code.startsWith('GEO_INSET_'))).toEqual(
          expected.diagnostics,
        );
        // Puerto Rico is never drawn on the main map, dropped or not.
        expect(layout.views![0].features.map((mark) => mark.id)).not.toContain('72');
      });
    }
  }

  it('counts the point rows of a dropped inset and leaves them off the main map', () => {
    const withPoints = (removeFromMain: boolean): GeoMapSpec => {
      const spec = puertoRicoSpec();
      spec.geo.insets![0] = { ...spec.geo.insets![0], pointIds: ['PR'], removeFromMain };
      spec.points = {
        data: [
          { id: 'TX', lon: -99, lat: 31 },
          { id: 'PR', lon: -66.5, lat: 18.2 },
        ],
        longitude: { field: 'lon', type: 'quantitative' },
        latitude: { field: 'lat', type: 'quantitative' },
        key: { field: 'id', type: 'nominal' },
      };
      return spec;
    };
    const removed = compile(withPoints(true), 640, 360).layout;
    expect(removed.views!.map((view) => view.viewId)).toEqual(['root']);
    expect(insetWarnings(removed)).toEqual([
      expect.objectContaining({
        code: 'GEO_INSET_DROPPED',
        context: { id: 'pr', featureIds: ['72'], pointRows: 1 },
      }),
    ]);
    expect(removed.views![0].pointMarks.map((mark) => mark.key)).toEqual(['TX']);
    // Kept on the main map, the rows aren't missing, so the warning doesn't count them.
    const kept = compile(withPoints(false), 640, 360).layout;
    expect(insetWarnings(kept)).toEqual([
      expect.objectContaining({ context: { id: 'pr', featureIds: ['72'], pointRows: 0 } }),
    ]);
  });

  it('drops the inset rather than shrink the main map below half the frame', () => {
    // Authored, the 120px inset leaves the main map under 48px at 640x360; any narrower inset
    // wraps its caption taller, so the fallback drops it and the main map keeps the frame.
    const { layout } = compile(puertoRicoSpec(), 640, 360);
    expect(layout.views!.map((view) => view.viewId)).toEqual(['root']);
    expect(layout.views![0].frame.height).toBeGreaterThan(150);
  });

  it('compiles insets authored at 60 and 80 px wide at 640x360', () => {
    for (const width of [60, 80]) {
      const { layout } = compile(puertoRicoSpec({ width }), 640, 360);
      expectInsetsInsideFrame(layout);
    }
  });

  it('wraps a scaled inset caption to its planned width', () => {
    // An inset authored wider than the chart scales to fit; short charts drop it instead,
    // because the fallback keeps half the frame for the main map.
    const scaled = [
      [375, 700],
      [320, 700],
    ]
      .map(([width, height]) => compile(puertoRicoSpec({ width: 600 }), width, height).layout)
      .flatMap((layout) => layout.views?.slice(1) ?? [])
      .filter((view) => view.frame.width < 600);
    expect(scaled.length).toBeGreaterThan(0);
    for (const view of scaled) {
      expect(view.label!.width).toBeLessThanOrEqual(view.frame.width);
      expect(view.labelBounds!.height).toBe(view.label!.height);
    }
  });

  it('falls back instead of throwing beside a side legend', () => {
    for (const [width, height] of [
      [640, 300],
      [480, 260],
    ]) {
      const { layout } = compile(puertoRicoSpec({ legend: { position: 'right' } }), width, height);
      expectInsetsInsideFrame(layout);
      expect(layout.views![0].features.map((mark) => mark.id)).not.toContain('72');
    }
  });

  it('still rejects an inset that is invalid at any size', () => {
    const spec = puertoRicoSpec();
    spec.geo.insets![0].placement = 'top-left' as 'bottom-left';
    expect(() => compileGeoMap(spec, { width: 640, height: 420 })).toThrow(
      'Invalid spec:\n/geo/insets/0/placement: Inset placement must be bottom-left or bottom-right.',
    );
  });
});
