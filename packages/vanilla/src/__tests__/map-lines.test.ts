import type { GeoMapLineMark, GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap, flowShapeFromPath } from '@opendata-ai/openchart-engine';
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
  arrow: true,
  path: 'M120,210 Q235,190 332,256',
  centerline: 'M120,210 Q235,190 332,256',
  startWidth: 3,
  ...flowShapeFromPath('M120,210 Q235,190 332,256', { width: 12, arrow: true }),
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
  arrow: false,
  path: 'M480,140 L468,225 L455,310',
  centerline: 'M480,140 L468,225 L455,310',
  startWidth: 1,
  ...flowShapeFromPath('M480,140 L468,225 L455,310', { width: 4, arrow: false }),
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
  arrow: false,
  path: 'M90,80 L95,125',
  centerline: 'M90,80 L95,125',
  startWidth: 0.75,
  ...flowShapeFromPath('M90,80 L95,125', { width: 1, arrow: false }),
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
  return {
    tag: 'g',
    attributes: {
      class: 'oc-map-line',
      'data-line-key': mark.key,
      'data-width': String(mark.strokeWidth),
      'data-start-width': String(mark.startWidth),
      role: 'img',
      ...(mark.arrow ? { 'data-arrow': 'true' } : {}),
      ...(mark.aria?.label ? { 'aria-label': mark.aria.label } : {}),
    },
    children: [
      {
        tag: 'path',
        attributes: {
          class: 'oc-map-line-hit',
          d: mark.centerline,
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
          class: 'oc-map-line-path',
          d: mark.shape,
          fill: mark.stroke,
          'fill-opacity': String(mark.strokeOpacity),
          'pointer-events': 'none',
        },
      },
    ],
  };
}

function expectCasings(scope: ParentNode) {
  const layer = scope.querySelector('.oc-map-lines')!;
  expect([...layer.children].map((child) => child.getAttribute('class'))).toEqual([
    'oc-map-line-casings',
    ...sampleMarks.map(() => 'oc-map-line'),
  ]);
  const casings = layer.firstElementChild!;
  expect(casings.getAttribute('pointer-events')).toBe('none');
  expect([...casings.children].map(readAttrs)).toEqual(
    sampleMarks.map((mark) => ({
      class: 'oc-map-line-casing',
      'data-line-key': mark.key,
      d: mark.shape,
      fill: 'none',
      stroke: mark.casing,
      'stroke-width': '2',
      'stroke-linejoin': 'round',
      'data-base-stroke-width': '2',
    })),
  );
  expect(layer.querySelector('linearGradient, .oc-map-line-arrow')).toBeNull();
}

function cameraLayerClasses(camera: Element): Array<string | null> {
  return [...camera.children].map((child) => child.getAttribute('class'));
}

describe('map flow lines rendering', () => {
  it('draws filled flow shapes above shared casings between borders and points', () => {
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
    expectCasings(camera!);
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
    expect(
      readLineMarks(rootCamera).map(({ attributes, ...mark }) => {
        delete attributes['data-line-zoom'];
        return { ...mark, attributes };
      }),
    ).toEqual(sampleMarks.map(expectedLineMark));
    expectCasings(rootCamera);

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
      return {
        key: line.getAttribute('data-line-key'),
        hitStrokeWidth: hit.getAttribute('stroke-width'),
        hitBaseStrokeWidth: hit.getAttribute('data-base-stroke-width'),
      };
    });

    expect(hitWidths).toEqual([
      {
        key: 'WA|OR',
        hitStrokeWidth: '8',
        hitBaseStrokeWidth: '8',
      },
      {
        key: 'CA|TX',
        hitStrokeWidth: '12',
        hitBaseStrokeWidth: '12',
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

  it('skips aria-label for empty or omitted labels and data-arrow for lines without arrows', () => {
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const marks: GeoMapLineMark[] = [
      { ...thinEmptyAria, key: 'empty-label', aria: { label: '' } },
      { ...thinEmptyAria, key: 'omitted-label', aria: {} },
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

    const staticSvg = renderMapSVG(layout, {
      animate: false,
      context: createRenderContext({ factory: staticFactory }),
    });
    const markup = serialize(staticSvg as unknown as StaticElement, { precision: null });
    expect(markup).not.toMatch(/NaN|Infinity/);
    const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml');
    expect(readLineMarks(parsed)).toEqual(sampleMarks.map(expectedLineMark));
    expectCasings(parsed);
    expect(markup).not.toMatch(/<mask| mask=|--oc-line-stagger|--oc-mark-index/);
  });

  it.each([
    ['zero width', { shape: '', strokeWidth: 0, startWidth: 0 }, thinEmptyAria.centerline],
    ['missing centerline', {}, ''],
    ['invalid width', { strokeWidth: NaN }, thinEmptyAria.centerline],
  ] as const)('keeps the hit group without paint for %s', (name, patch, d) => {
    const base = compileGeoMap(singleViewSpec(), SINGLE_VIEW_SIZE);
    const mark = { ...thinEmptyAria, ...patch };
    if (name === 'missing centerline') Reflect.deleteProperty(mark, 'centerline');
    const svg = renderMapSVG({ ...base, lineMarks: [mark] });
    expect([...svg.querySelectorAll('.oc-map-line > path')].map(readAttrs)).toEqual([
      {
        class: 'oc-map-line-hit',
        d,
        fill: 'none',
        stroke: 'transparent',
        'stroke-width': '8',
        'data-base-stroke-width': '8',
        'pointer-events': 'stroke',
      },
    ]);
    expect(svg.querySelector('.oc-map-line')?.getAttribute('role')).toBe('img');
    expect(svg.querySelector('.oc-map-line-casing, mask, [mask]')).toBeNull();
  });

  it.each([
    ['single view', singleViewSpec(), SINGLE_VIEW_SIZE],
    ['map with insets', viewsSpec(), VIEWS_SIZE],
  ] as const)('stamps synchronized flow masks for %s only during entrance', (_name, spec, size) => {
    const base = compileGeoMap({ ...spec, animation: { enter: { stagger: { delay: 75 } } } }, size);
    const layout = {
      ...base,
      lineMarks: sampleMarks,
      views: base.views?.map((view) =>
        view.viewId === 'root' ? { ...view, lineMarks: sampleMarks } : view,
      ),
    };
    const svg = renderMapSVG(layout, { animate: true });
    expect(svg.style.getPropertyValue('--oc-line-stagger')).toBe('75ms');
    const lines = [...svg.querySelectorAll<SVGGElement>('.oc-map-line')];
    expect(lines.map((line) => line.style.getPropertyValue('--oc-mark-index'))).toEqual([
      '0',
      '1',
      '2',
    ]);
    expect(
      lines.map((line) => {
        const mask = line.querySelector('mask');
        const key = line.getAttribute('data-line-key');
        const casing = [...svg.querySelectorAll('.oc-map-line-casing')].find(
          (el) => el.getAttribute('data-line-key') === key,
        );
        return {
          units: mask?.getAttribute('maskUnits'),
          paint: mask?.querySelector('path') && readAttrs(mask.querySelector('path')!),
          body:
            line.querySelector('.oc-map-line-path')?.getAttribute('mask') === `url(#${mask?.id})`,
          casing: casing?.getAttribute('mask') === `url(#${mask?.id})`,
        };
      }),
    ).toEqual(
      sampleMarks.map((mark) => ({
        units: 'userSpaceOnUse',
        body: true,
        casing: true,
        paint: {
          class: 'oc-map-line-reveal',
          d: mark.centerline,
          fill: 'none',
          stroke: 'white',
          pathLength: '1',
          'stroke-linecap': 'round',
          'stroke-width': String(
            mark.head
              ? Math.hypot(mark.head[0].x - mark.head[2].x, mark.head[0].y - mark.head[2].y) + 4
              : mark.strokeWidth + 4,
          ),
        },
      })),
    );
    expect(new Set(lines.map((line) => line.querySelector('mask')?.id)).size).toBe(lines.length);
    const staticSvg = renderMapSVG(layout);
    expect(staticSvg.querySelector('mask, [mask]')).toBeNull();
    expect(staticSvg.outerHTML).not.toMatch(/--oc-line-stagger|--oc-mark-index/);

    const disabled = compileGeoMap({ ...spec, animation: false }, size);
    const disabledSvg = renderMapSVG(
      { ...layout, animation: disabled.animation },
      { animate: true },
    );
    expect(disabledSvg.outerHTML).not.toMatch(/<mask| mask=|--oc-line-stagger|--oc-mark-index/);
  });
});
