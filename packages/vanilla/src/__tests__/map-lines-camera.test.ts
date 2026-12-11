import type {
  GeoMapLayout,
  GeoMapLineMark,
  GeoMapSpec,
  GeoViewLayout,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { applyMapCamera, counterScaleLines } from '../map-camera';
import { renderLineMarks } from '../map-lines';
import { createGeoMap, type GeoMapInstance } from '../map-mount';
import { renderMapSVG } from '../map-renderer';
import { findGeoViewScene, geoViewMapLayout } from '../map-view-renderer';
import { createRenderContext } from '../render-context';
import { renderStaticSVG } from '../static';

const SIZE = { width: 600, height: 400 };

function square(id: string, x: number): GeoJSON.Feature {
  return {
    type: 'Feature',
    id,
    properties: { name: id },
    geometry: {
      type: 'Polygon',
      coordinates: [
        [
          [x, 0],
          [x, 10],
          [x + 10, 10],
          [x + 10, 0],
          [x, 0],
        ],
      ],
    },
  };
}

const boundaries: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [square('A', 0), square('B', 40), square('C', 80)],
};

function baseSpec(overrides?: Partial<GeoMapSpec>): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: boundaries,
      projection: 'identity',
    },
    data: [
      { id: 'A', value: 1 },
      { id: 'B', value: 2 },
      { id: 'C', value: 3 },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    legend: { show: false },
    watermark: false,
    animation: false,
    ...overrides,
  };
}

const thinLine: GeoMapLineMark = {
  type: 'map-line',
  key: 'A|B',
  curve: 'arc',
  path: 'M50,200 Q150,150 250,200',
  x1: 50,
  y1: 200,
  x2: 250,
  y2: 200,
  length: 210,
  stroke: '#0a879e',
  strokeWidth: 2,
  strokeOpacity: 0.85,
  data: { from: 'A', to: 'B', volume: 10 },
  aria: { label: 'A to B: 10' },
  casing: '#ffffff',
  animationIndex: 0,
};

const wideLineWithArrow: GeoMapLineMark = {
  type: 'map-line',
  key: 'B|C',
  curve: 'arc',
  path: 'M250,200 Q350,150 450,200',
  arrowPath: 'M455,202 L442,194 L444,207 Z',
  x1: 250,
  y1: 200,
  x2: 450,
  y2: 200,
  length: 215,
  stroke: '#d97706',
  strokeWidth: 12,
  strokeOpacity: 0.85,
  data: { from: 'B', to: 'C', volume: 100 },
  aria: { label: 'B to C: 100' },
  casing: '#ffffff',
  animationIndex: 1,
};

function lineWidths(scope: ParentNode) {
  return [...scope.querySelectorAll('.oc-map-line')].map((group) => ({
    key: group.getAttribute('data-line-key'),
    hit: group.querySelector('.oc-map-line-hit')?.getAttribute('stroke-width') ?? null,
    casing: group.querySelector('.oc-map-line-casing')?.getAttribute('stroke-width') ?? null,
    visible: group.querySelector('.oc-map-line-path')?.getAttribute('stroke-width') ?? null,
    arrow: group.querySelector('.oc-map-line-arrow')?.getAttribute('stroke-width') ?? null,
    arrowD: group.querySelector('.oc-map-line-arrow')?.getAttribute('d') ?? null,
  }));
}

const cleanupMaps: GeoMapInstance[] = [];
const cleanupContainers: HTMLElement[] = [];
afterEach(() => {
  for (const map of cleanupMaps.splice(0)) map.destroy();
  for (const el of cleanupContainers.splice(0)) el.remove();
  vi.restoreAllMocks();
});

function mockReducedMotion() {
  return vi.spyOn(window, 'matchMedia').mockImplementation(
    (q) =>
      ({
        matches: q.includes('reduced-motion'),
        media: '',
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as MediaQueryList,
  );
}

describe('map flow lines camera counter-scaling', () => {
  it('counter-scales hit, casing, visible and arrow casing widths across zoom 4, 2 and 1 while preserving arrow geometry', () => {
    const layout = compileGeoMap(baseSpec(), SIZE);
    const svg = renderMapSVG(layout, { animate: false });
    const cameraGroup = svg.querySelector<SVGElement>('[data-oc-map-camera]')!;
    renderLineMarks(cameraGroup, [thinLine, wideLineWithArrow], createRenderContext());

    const center = { cx: layout.mapSize.width / 2, cy: layout.mapSize.height / 2 };

    applyMapCamera(svg, { ...center, k: 4 }, layout);
    expect(lineWidths(svg)).toEqual([
      {
        key: 'A|B',
        hit: '2',
        casing: '1',
        visible: '0.5',
        arrow: null,
        arrowD: null,
      },
      {
        key: 'B|C',
        hit: '3',
        casing: '3.5',
        visible: '3',
        arrow: '0.25',
        arrowD: wideLineWithArrow.arrowPath,
      },
    ]);

    applyMapCamera(svg, { ...center, k: 2 }, layout);
    expect(lineWidths(svg)).toEqual([
      {
        key: 'A|B',
        hit: '4',
        casing: '2',
        visible: '1',
        arrow: null,
        arrowD: null,
      },
      {
        key: 'B|C',
        hit: '6',
        casing: '7',
        visible: '6',
        arrow: '0.5',
        arrowD: wideLineWithArrow.arrowPath,
      },
    ]);

    applyMapCamera(svg, { ...center, k: 1 }, layout);
    expect(lineWidths(svg)).toEqual([
      {
        key: 'A|B',
        hit: '8',
        casing: '4',
        visible: '2',
        arrow: null,
        arrowD: null,
      },
      {
        key: 'B|C',
        hit: '12',
        casing: '14',
        visible: '12',
        arrow: '1',
        arrowD: wideLineWithArrow.arrowPath,
      },
    ]);
  });

  it('leaves hand-built paths without valid data-base-stroke-width untouched', () => {
    const layout = compileGeoMap(baseSpec(), SIZE);
    const svg = renderMapSVG(layout, { animate: false });
    const cameraGroup = svg.querySelector<SVGElement>('[data-oc-map-camera]')!;
    renderLineMarks(cameraGroup, [thinLine], createRenderContext());

    const lineGroup = cameraGroup.querySelector('.oc-map-line')!;
    const hitPath = lineGroup.querySelector('.oc-map-line-hit')!;
    const casingPath = lineGroup.querySelector('.oc-map-line-casing')!;
    const visiblePath = lineGroup.querySelector('.oc-map-line-path')!;

    hitPath.removeAttribute('data-base-stroke-width');
    casingPath.setAttribute('data-base-stroke-width', '');
    const customInvalid = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    customInvalid.setAttribute('class', 'oc-map-line-extra');
    customInvalid.setAttribute('stroke-width', '5');
    customInvalid.setAttribute('data-base-stroke-width', 'not-a-number');
    lineGroup.appendChild(customInvalid);

    const negativeBase = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    negativeBase.setAttribute('class', 'oc-map-line-negative');
    negativeBase.setAttribute('stroke-width', '3');
    negativeBase.setAttribute('data-base-stroke-width', '-2');
    lineGroup.appendChild(negativeBase);

    const center = { cx: layout.mapSize.width / 2, cy: layout.mapSize.height / 2 };
    applyMapCamera(svg, { ...center, k: 4 }, layout);

    expect(hitPath.getAttribute('stroke-width')).toBe('8');
    expect(casingPath.getAttribute('stroke-width')).toBe('4');
    expect(visiblePath.getAttribute('stroke-width')).toBe('0.5');
    expect(customInvalid.getAttribute('stroke-width')).toBe('5');
    expect(negativeBase.getAttribute('stroke-width')).toBe('3');
  });

  it('ignores non-positive or non-finite zoom values in counterScaleLines', () => {
    const layout = compileGeoMap(baseSpec(), SIZE);
    const svg = renderMapSVG(layout, { animate: false });
    const cameraGroup = svg.querySelector<SVGElement>('[data-oc-map-camera]')!;
    renderLineMarks(cameraGroup, [thinLine, wideLineWithArrow], createRenderContext());

    const before = lineWidths(svg);
    for (const invalidZoom of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) {
      counterScaleLines(cameraGroup, invalidZoom);
      expect(lineWidths(svg)).toEqual(before);
    }
  });

  it('counter-scales lines per view on initial renderGeoMapViews focus and isolated view camera moves', () => {
    const base = compileGeoMap(baseSpec(), SIZE);
    const makeView = (
      viewId: string,
      x: number,
      focus: GeoViewLayout['focus'],
      lineMarks: GeoMapLineMark[],
    ): GeoViewLayout => ({
      viewId,
      frame: { x, y: 0, width: 200, height: 160 },
      viewport: { x, y: 20, width: 200, height: 140 },
      mapSize: { width: 200, height: 140 },
      features: base.features,
      borders: base.borders,
      pointMarks: [],
      lineMarks,
      focus,
      detailLayers: [],
      projectionContext: { projection: 'identity', space: 'source' },
    });

    const layout: GeoMapLayout = {
      ...base,
      views: [
        makeView(
          'root',
          0,
          {
            ids: ['A'],
            target: { x: 0, y: 0, width: 50, height: 35, padding: 0 },
          },
          [thinLine],
        ),
        makeView('island', 220, null, [wideLineWithArrow]),
      ],
    };

    const svg = renderMapSVG(layout, { animate: false });
    const rootScene = findGeoViewScene(svg, 'root')!;
    const islandScene = findGeoViewScene(svg, 'island')!;

    // Root view focus fits 50x35 into 200x140 -> k = 4; island stays at k = 1.
    expect(lineWidths(rootScene)).toEqual([
      {
        key: 'A|B',
        hit: '2',
        casing: '1',
        visible: '0.5',
        arrow: null,
        arrowD: null,
      },
    ]);
    expect(lineWidths(islandScene)).toEqual([
      {
        key: 'B|C',
        hit: '12',
        casing: '14',
        visible: '12',
        arrow: '1',
        arrowD: wideLineWithArrow.arrowPath,
      },
    ]);

    // Zooming the island view leaves root untouched and counter-scales island to k = 2.
    applyMapCamera(
      islandScene,
      { cx: 100, cy: 70, k: 2 },
      geoViewMapLayout(layout, layout.views![1]),
    );
    expect(lineWidths(rootScene)).toEqual([
      {
        key: 'A|B',
        hit: '2',
        casing: '1',
        visible: '0.5',
        arrow: null,
        arrowD: null,
      },
    ]);
    expect(lineWidths(islandScene)).toEqual([
      {
        key: 'B|C',
        hit: '6',
        casing: '7',
        visible: '6',
        arrow: '0.5',
        arrowD: wideLineWithArrow.arrowPath,
      },
    ]);
  });

  it('counter-scales flow lines during reader zoom (geo.zoom) and static export with geo.focus', () => {
    mockReducedMotion();
    const flowSpec: GeoMapSpec = baseSpec({
      geo: {
        features: boundaries,
        projection: 'identity',
        zoom: true,
      },
      lines: {
        data: [
          { from: 'A', to: 'B', volume: 10 },
          { from: 'B', to: 'C', volume: 100 },
        ],
        feature: { field: 'from', type: 'nominal' },
        feature2: { field: 'to', type: 'nominal' },
        size: {
          field: 'volume',
          type: 'quantitative',
          scale: { domain: [0, 100], range: [2, 12] },
        },
        arrow: true,
      },
    });

    const container = createContainer(600, 400);
    cleanupContainers.push(container);
    const map = createGeoMap(container, flowSpec, { autoResize: false });
    cleanupMaps.push(map);

    const strokeSummary = (root: ParentNode) =>
      lineWidths(root).map((w) => ({
        key: w.key,
        hit: w.hit,
        casing: w.casing,
        visible: w.visible,
        arrow: w.arrow,
      }));

    expect(strokeSummary(container)).toEqual([
      { key: 'B|C', hit: '12', casing: '14', visible: '12', arrow: '1' },
      { key: 'A|B', hit: '8', casing: '5', visible: '3', arrow: '1' },
    ]);

    // Reader zoom button zooms to 2x.
    container.querySelector<HTMLButtonElement>('[data-zoom="in"]')!.click();
    expect(map.getCamera().k).toBe(2);
    expect(strokeSummary(container)).toEqual([
      { key: 'B|C', hit: '6', casing: '7', visible: '6', arrow: '0.5' },
      { key: 'A|B', hit: '4', casing: '2.5', visible: '1.5', arrow: '0.5' },
    ]);

    // Keyboard '+' zooms to 4x.
    const svg = container.querySelector('svg')!;
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    expect(map.getCamera().k).toBe(4);
    expect(strokeSummary(container)).toEqual([
      { key: 'B|C', hit: '3', casing: '3.5', visible: '3', arrow: '0.25' },
      { key: 'A|B', hit: '2', casing: '1.25', visible: '0.75', arrow: '0.25' },
    ]);

    // Keyboard '0' resets zoom back to 1.
    svg.dispatchEvent(new KeyboardEvent('keydown', { key: '0', bubbles: true }));
    expect(map.getCamera().k).toBe(1);
    expect(strokeSummary(container)).toEqual([
      { key: 'B|C', hit: '12', casing: '14', visible: '12', arrow: '1' },
      { key: 'A|B', hit: '8', casing: '5', visible: '3', arrow: '1' },
    ]);
    map.destroy();

    // Authored geo.focus via mounted createGeoMap and static SSR export (StaticElement path).
    const focusSpec: GeoMapSpec = {
      ...flowSpec,
      geo: {
        features: boundaries,
        projection: 'identity',
        focus: { features: ['A'], padding: 0 },
      },
    };
    const focusedContainer = createContainer(600, 400);
    cleanupContainers.push(focusedContainer);
    const focusedMap = createGeoMap(focusedContainer, focusSpec, { autoResize: false });
    cleanupMaps.push(focusedMap);
    const focusedK = focusedMap.getCamera().k;
    expect(focusedK).toBeGreaterThan(1);

    const numericSummary = (root: ParentNode) =>
      lineWidths(root).map((w) => ({
        key: w.key,
        hit: Number(w.hit),
        casing: Number(w.casing),
        visible: Number(w.visible),
        arrow: Number(w.arrow),
      }));

    const expectedFocused = [
      {
        key: 'B|C',
        hit: 12 / focusedK,
        casing: 14 / focusedK,
        visible: 12 / focusedK,
        arrow: 1 / focusedK,
      },
      {
        key: 'A|B',
        hit: 8 / focusedK,
        casing: 5 / focusedK,
        visible: 3 / focusedK,
        arrow: 1 / focusedK,
      },
    ];
    expect(numericSummary(focusedContainer)).toEqual(expectedFocused);
    focusedMap.destroy();

    const markup = renderStaticSVG(focusSpec, { ...SIZE, precision: null });
    expect(markup).not.toMatch(/NaN|Infinity/);
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    expect(numericSummary(parsed)).toEqual(expectedFocused);
  });
});
