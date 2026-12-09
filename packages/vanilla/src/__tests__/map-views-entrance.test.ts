import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { interpolateRgb } from 'd3-interpolate';
import usCounties from 'us-atlas/counties-10m.json';
import { describe, expect, it } from 'vitest';
import worldCountries from 'world-atlas/countries-110m.json';
import { createFrameSampler } from '../export-gif';
import { renderMapSVG } from '../map-renderer';

const SIZE = { width: 600, height: 400 };
/** Insets are dropped when the map is too small to fit them. */
const INSET_SIZE = { width: 960, height: 720 };

/** Issue #198's map: drawn in views because the topology is picked by objectKey. */
const worldViewsSpec = {
  type: 'map',
  geo: { features: worldCountries, projection: 'equalEarth', objectKey: 'countries' },
  data: [
    { id: '840', v: 1 },
    { id: '124', v: 2 },
    { id: '076', v: 3 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
  },
  animation: { enter: { trigger: 'mount' } },
} as unknown as GeoMapSpec;

const countyIds = (prefix: string) =>
  (
    usCounties as unknown as { objects: { counties: { geometries: Array<{ id: string }> } } }
  ).objects.counties.geometries
    .map((geometry) => String(geometry.id))
    .filter((id) => id.startsWith(prefix));

/** Every US county (>200 features) with Alaska and Hawaii moved into insets, plus points in each view. */
const countiesWithInsetsSpec = {
  type: 'map',
  animation: { enter: { trigger: 'mount' } },
  geo: {
    features: usCounties,
    objectKey: 'counties',
    projection: 'albersUsa',
    insets: [
      {
        id: 'alaska',
        label: 'Alaska',
        featureIds: countyIds('02'),
        pointIds: ['anchorage'],
        placement: 'bottom-left',
        width: 140,
      },
      {
        id: 'hawaii',
        label: 'Hawaii',
        featureIds: countyIds('15'),
        pointIds: ['honolulu'],
        placement: 'bottom-right',
        width: 140,
      },
    ],
  },
  data: [],
  encoding: {},
  points: {
    data: [
      { id: 'anchorage', longitude: -149.9003, latitude: 61.2181 },
      { id: 'honolulu', longitude: -157.8583, latitude: 21.3069 },
      { id: 'austin', longitude: -97.7431, latitude: 30.2672 },
      { id: 'denver', longitude: -104.9903, latitude: 39.7392 },
    ],
    key: { field: 'id', type: 'nominal' },
    longitude: { field: 'longitude', type: 'quantitative' },
    latitude: { field: 'latitude', type: 'quantitative' },
  },
} as unknown as GeoMapSpec;

const features = (scope: ParentNode) => [
  ...scope.querySelectorAll<SVGPathElement>('path.oc-map-feature'),
];
const viewScene = (svg: SVGSVGElement, id: string) =>
  svg.querySelector<SVGGElement>(`[data-geo-view-id="${id}"]`)!;

describe('views-path entrance (#198)', () => {
  it('ends every region on its own fill', () => {
    const layout = compileGeoMap(worldViewsSpec, SIZE);
    expect(layout.views?.length).toBeGreaterThan(0);
    const svg = renderMapSVG(layout, { animate: true });

    expect(svg.classList.contains('oc-animate')).toBe(true);
    const paths = features(svg);
    expect(paths.length).toBe(layout.views!.flatMap((view) => view.features).length);
    for (const path of paths) {
      expect(path.style.getPropertyValue('--oc-feature-fill')).toBe(path.getAttribute('fill'));
    }
    // Under 200 features the sweep staggers each region.
    expect(paths.every((path) => path.style.getPropertyValue('--oc-map-delay') !== '')).toBe(true);
  });

  it('a GIF of the entrance ends each region on its static fill', () => {
    const layout = compileGeoMap(worldViewsSpec, SIZE);
    const svg = renderMapSVG(layout, { animate: true });
    const sampler = createFrameSampler(svg, layout.animation);
    sampler.apply(sampler.endMs);
    const paths = features(svg);
    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) {
      const own = path.getAttribute('fill')!;
      // No-data regions carry a hatch, which switches rather than mixes.
      const expected = own.startsWith('url(') ? own : interpolateRgb(own, own)(1);
      expect(path.style.getPropertyValue('fill')).toBe(expected);
    }
  });

  it('stamps nothing when the entrance is off', () => {
    const svg = renderMapSVG(compileGeoMap(worldViewsSpec, SIZE), { animate: false });
    expect(svg.classList.contains('oc-animate')).toBe(false);
    for (const path of features(svg)) {
      expect(path.style.getPropertyValue('--oc-feature-fill')).toBe('');
      expect(path.hasAttribute('data-animation-index')).toBe(false);
    }
  });

  it('dims features outside a views-path focus and fades them straight to the dim', () => {
    const spec = {
      ...worldViewsSpec,
      geo: { ...worldViewsSpec.geo, focus: { features: ['840'] } },
    } as GeoMapSpec;
    const svg = renderMapSVG(compileGeoMap(spec, SIZE), { animate: true });
    const paths = features(svg);
    const focused = paths.find((path) => path.getAttribute('data-feature-id') === '840')!;
    const others = paths.filter((path) => path !== focused);
    expect(focused.style.getPropertyValue('--oc-feature-target-opacity')).toBe('');
    expect(focused.style.getPropertyValue('opacity')).toBe('');
    expect(others.length).toBeGreaterThan(0);
    for (const path of others) {
      expect(path.style.getPropertyValue('opacity')).not.toBe('');
      expect(path.style.getPropertyValue('--oc-feature-target-opacity')).toBe(
        path.style.getPropertyValue('opacity'),
      );
    }
  });
});

describe('one entrance sweep across views', () => {
  const layout = compileGeoMap(countiesWithInsetsSpec, INSET_SIZE);
  const svg = renderMapSVG(layout, { animate: true });

  it('makes one bulk decision for the whole svg, insets included', () => {
    expect(layout.views!.map((view) => view.viewId)).toEqual(['root', 'alaska', 'hawaii']);
    // Hawaii alone has 5 counties; it still fades with the map, not per feature.
    expect(layout.views![2].features.length).toBeLessThan(200);
    const groups = [...svg.querySelectorAll('.oc-map-features')];
    expect(groups).toHaveLength(3);
    for (const group of groups) expect(group.hasAttribute('data-bulk-animate')).toBe(true);
    for (const path of features(svg)) {
      expect(path.style.getPropertyValue('--oc-feature-fill')).toBe('');
    }
  });

  it('continues point indexes and the shared point stagger across views', () => {
    const [root, alaska, hawaii] = ['root', 'alaska', 'hawaii'].map((id) =>
      [...viewScene(svg, id).querySelectorAll<SVGElement>('.oc-map-point')].map((point) =>
        Number(point.style.getPropertyValue('--oc-mark-index')),
      ),
    );
    expect([root.length, alaska.length, hawaii.length]).toEqual([2, 1, 1]);
    // Each inset's points come after every point drawn before it, never sharing a slot.
    expect(alaska[0]).toBeGreaterThan(Math.max(...root));
    expect(hawaii[0]).toBeGreaterThan(alaska[0]);
    expect(svg.style.getPropertyValue('--oc-point-stagger')).toMatch(/^\d+(\.\d+)?ms$/);
  });

  it('continues feature indexes and delays after the root view when not in bulk', () => {
    const states = {
      ...countiesWithInsetsSpec,
      geo: {
        ...countiesWithInsetsSpec.geo,
        features: usCounties,
        objectKey: 'states',
        insets: [
          {
            id: 'alaska',
            label: 'Alaska',
            featureIds: ['02'],
            placement: 'bottom-left',
            width: 140,
          },
          {
            id: 'hawaii',
            label: 'Hawaii',
            featureIds: ['15'],
            placement: 'bottom-right',
            width: 140,
          },
        ],
      },
      data: [
        { id: '48', v: 1 },
        { id: '02', v: 2 },
        { id: '15', v: 3 },
      ],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'v', type: 'quantitative' },
      },
      points: undefined,
    } as unknown as GeoMapSpec;
    const statesLayout = compileGeoMap(states, INSET_SIZE);
    expect(statesLayout.views!.map((view) => view.viewId)).toEqual(['root', 'alaska', 'hawaii']);
    const statesSvg = renderMapSVG(statesLayout, { animate: true });
    const indexes = ['root', 'alaska', 'hawaii'].flatMap((id) =>
      features(viewScene(statesSvg, id)).map((path) =>
        Number(path.getAttribute('data-animation-index')),
      ),
    );
    const total = statesLayout.views!.reduce((n, view) => n + view.features.length, 0);
    expect(new Set(indexes).size).toBe(total);
    const rootCount = statesLayout.views![0].features.length;
    expect(Math.min(...indexes.slice(rootCount))).toBeGreaterThan(
      Math.max(...indexes.slice(0, rootCount)),
    );
    const delays = features(statesSvg).map((path) => path.style.getPropertyValue('--oc-map-delay'));
    expect(new Set(delays).size).toBe(total);
  });
});
