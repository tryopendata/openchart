import type { GeoMapLineMark, GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import usStates from 'us-atlas/states-10m.json';
import { describe, expect, it } from 'vitest';
import { renderMapGraphic, renderMapSVG } from '../map-renderer';
import { findGeoViewScene } from '../map-view-renderer';
import { createRenderContext } from '../render-context';
import { type StaticElement, serialize, staticFactory } from '../static-dom';

const SINGLE_VIEW_SIZE = { width: 600, height: 400 };
const VIEWS_SIZE = { width: 960, height: 720 };

function singleViewSpec(): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      projection: 'mercator',
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'west',
            properties: { name: 'West' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [-120, 35],
                  [-110, 35],
                  [-110, 45],
                  [-120, 45],
                  [-120, 35],
                ],
              ],
            },
          },
          {
            type: 'Feature',
            id: 'east',
            properties: { name: 'East' },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [-85, 35],
                  [-75, 35],
                  [-75, 45],
                  [-85, 45],
                  [-85, 35],
                ],
              ],
            },
          },
        ],
      },
    },
    data: [],
    encoding: {},
    points: {
      data: [
        { id: 'w', lon: -115, lat: 40 },
        { id: 'e', lon: -80, lat: 40 },
      ],
      key: { field: 'id', type: 'nominal' },
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
    },
    legend: { show: false },
    watermark: false,
    animation: false,
  };
}

function viewsSpec(): GeoMapSpec {
  return {
    type: 'map',
    geo: {
      features: usStates,
      objectKey: 'states',
      projection: 'albersUsa',
      insets: [
        {
          id: 'alaska',
          label: 'Alaska',
          featureIds: ['02'],
          pointIds: ['anchorage'],
          placement: 'bottom-left',
          width: 140,
        },
      ],
    },
    data: [],
    encoding: {},
    points: {
      data: [
        { id: 'anchorage', lon: -149.9003, lat: 61.2181 },
        { id: 'austin', lon: -97.7431, lat: 30.2672 },
        { id: 'denver', lon: -104.9903, lat: 39.7392 },
      ],
      key: { field: 'id', type: 'nominal' },
      longitude: { field: 'lon', type: 'quantitative' },
      latitude: { field: 'lat', type: 'quantitative' },
    },
    legend: { show: false },
    watermark: false,
    animation: false,
  };
}

const wideWithArrow: GeoMapLineMark = {
  type: 'map-line',
  key: 'CA|TX',
  curve: 'arc',
  path: 'M120,210 Q235,190 332,256',
  arrowPath: 'M340,260 L328,250 L331,262 Z',
  x1: 120,
  y1: 210,
  x2: 340,
  y2: 260,
  length: 235.4,
  stroke: '#0a879e',
  strokeWidth: 12,
  strokeOpacity: 0.7,
  data: { from: 'CA', to: 'TX', volume: 102000 },
  aria: { label: 'California to Texas: 102,000' },
  casing: '#ffffff',
  animationIndex: 0,
};

const mediumNoArrow: GeoMapLineMark = {
  type: 'map-line',
  key: 'NY|FL',
  curve: 'great-circle',
  path: 'M480,140 L468,225 L455,310',
  x1: 480,
  y1: 140,
  x2: 455,
  y2: 310,
  length: 172.5,
  stroke: '#d97706',
  strokeWidth: 4,
  strokeOpacity: 0.85,
  data: { from: 'NY', to: 'FL', volume: 54000 },
  aria: { label: 'New York to Florida: 54,000' },
  casing: '#ffffff',
  animationIndex: 1,
};

const thinEmptyAria: GeoMapLineMark = {
  type: 'map-line',
  key: 'WA|OR',
  curve: 'straight',
  path: 'M90,80 L95,125',
  x1: 90,
  y1: 80,
  x2: 95,
  y2: 125,
  length: 45.28,
  stroke: '#64748b',
  strokeWidth: 1,
  strokeOpacity: 0.5,
  data: { from: 'WA', to: 'OR', volume: 4000 },
  aria: { label: '' },
  casing: '#101418',
  animationIndex: 2,
};

const sampleMarks: GeoMapLineMark[] = [wideWithArrow, mediumNoArrow, thinEmptyAria];

function readAttrs(el: Element): Record<string, string> {
  return Object.fromEntries([...el.attributes].map(({ name, value }) => [name, value]));
}

function readLineMarks(scope: ParentNode) {
  return [...scope.querySelectorAll('.oc-map-lines > .oc-map-line')].map((group) => ({
    tag: group.localName,
    attributes: readAttrs(group),
    children: [...group.children].map((child) => ({
      tag: child.localName,
      attributes: readAttrs(child),
    })),
  }));
}

function expectedLineMark(mark: GeoMapLineMark) {
  const hitWidth = String(Math.max(8, mark.strokeWidth));
  const casingWidth = String(mark.strokeWidth + 2);
  const hasArrow = Boolean(mark.arrowPath);
  return {
    tag: 'g',
    attributes: {
      class: 'oc-map-line',
      'data-line-key': mark.key,
      'data-curve': mark.curve,
      'data-x1': String(mark.x1),
      'data-y1': String(mark.y1),
      'data-x2': String(mark.x2),
      'data-y2': String(mark.y2),
      'data-line-length': String(mark.length),
      role: 'img',
      ...(hasArrow ? { 'data-arrow': 'true' } : {}),
      ...(mark.aria?.label ? { 'aria-label': mark.aria.label } : {}),
    },
    children: [
      {
        tag: 'path',
        attributes: {
          class: 'oc-map-line-hit',
          d: mark.path,
          fill: 'none',
          stroke: 'transparent',
          'stroke-width': hitWidth,
          'data-base-stroke-width': hitWidth,
          'pointer-events': 'stroke',
        },
      },
      {
        tag: 'path',
        attributes: {
          class: 'oc-map-line-casing',
          d: mark.path,
          fill: 'none',
          stroke: mark.casing,
          'stroke-width': casingWidth,
          'stroke-linecap': 'round',
          'data-base-stroke-width': casingWidth,
          'pointer-events': 'none',
        },
      },
      { tag: 'defs', attributes: {} },
      {
        tag: 'path',
        attributes: {
          class: 'oc-map-line-path',
          d: mark.path,
          fill: 'none',
          stroke: expect.stringMatching(/^url\(#oc-map-line-fade/),
          'stroke-width': String(mark.strokeWidth),
          'stroke-opacity': String(mark.strokeOpacity),
          'stroke-linecap': 'round',
          'data-base-stroke-width': String(mark.strokeWidth),
          'pointer-events': 'none',
        },
      },
      ...(hasArrow
        ? [
            {
              tag: 'path',
              attributes: {
                class: 'oc-map-line-arrow',
                d: mark.arrowPath!,
                fill: mark.stroke,
                'fill-opacity': String(mark.strokeOpacity),
                stroke: mark.casing,
                'stroke-width': '1',
                'stroke-linejoin': 'round',
                'paint-order': 'stroke',
                'data-base-stroke-width': '1',
                'pointer-events': 'none',
              },
            },
          ]
        : []),
    ],
  };
}

function cameraLayerClasses(camera: Element): Array<string | null> {
  return [...camera.children].map((child) => child.getAttribute('class'));
}

describe('map flow lines rendering', () => {
  it('draws every line mark attribute, hit path, visible path and arrow in order between borders and points on the single-view path', () => {
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    expect(base.views).toBeUndefined();
    const layout = { ...base, lineMarks: sampleMarks };

    const { svg } = renderMapGraphic(layout);
    const camera = svg.querySelector('.oc-map-camera');
    expect(camera).not.toBeNull();
    expect(cameraLayerClasses(camera!)).toEqual([
      'oc-map-features',
      'oc-map-borders',
      'oc-map-lines',
      'oc-map-points',
    ]);
    expect(readLineMarks(camera!)).toEqual(sampleMarks.map(expectedLineMark));
  });

  it('draws lines inside the root view camera only, between borders and points, on the views path', () => {
    const base = compileGeoMap(viewsSpec(), VIEWS_SIZE);
    expect(base.views?.map((view) => view.viewId)).toEqual(['root', 'alaska']);
    const views = base.views!.map((view, index) =>
      index === 0 ? { ...view, lineMarks: sampleMarks } : { ...view, lineMarks: undefined },
    );
    const layout = { ...base, lineMarks: sampleMarks, views };

    const svg = renderMapSVG(layout);
    const rootScene = findGeoViewScene(svg, 'root');
    const alaskaScene = findGeoViewScene(svg, 'alaska');
    expect(rootScene).not.toBeNull();
    expect(alaskaScene).not.toBeNull();

    const rootCamera = rootScene!.querySelector('.oc-map-camera')!;
    const alaskaCamera = alaskaScene!.querySelector('.oc-map-camera')!;

    expect(cameraLayerClasses(rootCamera)).toEqual([
      'oc-map-features',
      'oc-map-borders',
      'oc-map-lines',
      'oc-map-points',
    ]);
    expect(readLineMarks(rootCamera)).toEqual(sampleMarks.map(expectedLineMark));

    expect(alaskaCamera.querySelector('.oc-map-lines')).toBeNull();
    expect(cameraLayerClasses(alaskaCamera)).toEqual([
      'oc-map-features',
      'oc-map-borders',
      'oc-map-points',
    ]);
    expect([...svg.querySelectorAll('.oc-map-lines')]).toEqual([
      rootCamera.querySelector('.oc-map-lines'),
    ]);
  });

  it('floors hit-path stroke width at 8 px for a 1 px line and keeps 12 px for a 12 px line', () => {
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const layout = { ...base, lineMarks: [thinEmptyAria, wideWithArrow] };

    const svg = renderMapSVG(layout);
    const hitWidths = [...svg.querySelectorAll('.oc-map-line')].map((line) => {
      const hit = line.querySelector('.oc-map-line-hit')!;
      const visible = line.querySelector('.oc-map-line-path')!;
      return {
        key: line.getAttribute('data-line-key'),
        hitStrokeWidth: hit.getAttribute('stroke-width'),
        hitBaseStrokeWidth: hit.getAttribute('data-base-stroke-width'),
        visibleStrokeWidth: visible.getAttribute('stroke-width'),
        visibleBaseStrokeWidth: visible.getAttribute('data-base-stroke-width'),
      };
    });

    expect(hitWidths).toEqual([
      {
        key: 'WA|OR',
        hitStrokeWidth: '8',
        hitBaseStrokeWidth: '8',
        visibleStrokeWidth: '1',
        visibleBaseStrokeWidth: '1',
      },
      {
        key: 'CA|TX',
        hitStrokeWidth: '12',
        hitBaseStrokeWidth: '12',
        visibleStrokeWidth: '12',
        visibleBaseStrokeWidth: '12',
      },
    ]);
  });

  it('renders no .oc-map-lines group for empty lineMarks or views without lineMarks', () => {
    const singleBase = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const singleSvg = renderMapSVG({ ...singleBase, lineMarks: [] });
    expect(singleSvg.querySelector('.oc-map-lines')).toBeNull();
    expect(cameraLayerClasses(singleSvg.querySelector('.oc-map-camera')!)).toEqual([
      'oc-map-features',
      'oc-map-borders',
      'oc-map-points',
    ]);

    const viewsBase = compileGeoMap(viewsSpec(), VIEWS_SIZE);
    const viewsWithoutLines = viewsBase.views!.map((view, index) => ({
      ...view,
      lineMarks: index === 0 ? undefined : [],
    }));
    const viewsSvg = renderMapSVG({ ...viewsBase, lineMarks: [], views: viewsWithoutLines });
    expect(viewsSvg.querySelector('.oc-map-lines')).toBeNull();
  });

  it('skips aria-label for empty or omitted labels and skips arrow DOM for absent or empty arrowPath', () => {
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const marks: GeoMapLineMark[] = [
      { ...thinEmptyAria, key: 'empty-label', aria: { label: '' }, arrowPath: undefined },
      { ...thinEmptyAria, key: 'omitted-label', aria: {}, arrowPath: '' },
    ];
    const svg = renderMapSVG({ ...base, lineMarks: marks });
    const rendered = [...svg.querySelectorAll('.oc-map-line')].map((group) => ({
      key: group.getAttribute('data-line-key'),
      role: group.getAttribute('role'),
      hasAriaLabel: group.hasAttribute('aria-label'),
      hasDataArrow: group.hasAttribute('data-arrow'),
      arrow: group.querySelector('.oc-map-line-arrow'),
    }));

    expect(rendered).toEqual([
      { key: 'empty-label', role: 'img', hasAriaLabel: false, hasDataArrow: false, arrow: null },
      { key: 'omitted-label', role: 'img', hasAriaLabel: false, hasDataArrow: false, arrow: null },
    ]);
  });

  it('renders lines via ctx.factory for static SVG serialization and stamps no animation vars', () => {
    const base = compileGeoMap(
      { ...singleViewSpec(), animation: { enter: { trigger: 'mount' } } },
      SINGLE_VIEW_SIZE,
    );
    const layout = { ...base, lineMarks: sampleMarks };

    const animatedSvg = renderMapSVG(layout, { animate: true });
    for (const node of animatedSvg.querySelectorAll('.oc-map-lines, .oc-map-lines *')) {
      expect(node.getAttribute('style')).toBeNull();
    }

    const staticSvg = renderMapSVG(layout, {
      animate: false,
      context: createRenderContext({ factory: staticFactory }),
    });
    const markup = serialize(staticSvg as unknown as StaticElement, { precision: null });
    expect(markup).not.toMatch(/NaN|Infinity/);
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    expect(readLineMarks(parsed)).toEqual(sampleMarks.map(expectedLineMark));
  });
});

describe('map flow line fade', () => {
  it('paints each single-path line with a gradient from a faded origin to its full color', () => {
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const svg = renderMapSVG({ ...base, lineMarks: [wideWithArrow] });
    const path = svg.querySelector('.oc-map-line-path')!;
    const id = path.getAttribute('stroke')!.slice(5, -1);
    const gradient = svg.querySelector(`linearGradient#${id}`)!;
    expect(readAttrs(gradient)).toMatchObject({
      gradientUnits: 'userSpaceOnUse',
      x1: '120',
      y1: '210',
      x2: '340',
      y2: '260',
    });
    expect([...gradient.querySelectorAll('stop')].map(readAttrs)).toEqual([
      { offset: '0', 'stop-color': '#0a879e', 'stop-opacity': '0.3' },
      { offset: '1', 'stop-color': '#0a879e', 'stop-opacity': '1' },
    ]);
  });

  it('keeps a flat stroke for a path split at the seam and for url() paints', () => {
    const split = { ...mediumNoArrow, path: 'M480,140 L468,225 M10,20 L30,40' };
    const patterned = { ...thinEmptyAria, stroke: 'url(#hatch)' };
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const svg = renderMapSVG({ ...base, lineMarks: [split, patterned] });
    expect(
      [...svg.querySelectorAll('.oc-map-line-path')].map((path) => path.getAttribute('stroke')),
    ).toEqual(['#d97706', 'url(#hatch)']);
    expect(svg.querySelector('.oc-map-line-fade')).toBeNull();
  });
});
