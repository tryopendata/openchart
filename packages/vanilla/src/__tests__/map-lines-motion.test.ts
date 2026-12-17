import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import { flowShapeFromPath } from '@opendata-ai/openchart-engine/internal';
import { expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { geoLabelSpec } from '../__test-fixtures__/geo-label-spec';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import * as mapExport from '../export';
import { createFrameSampler } from '../export-gif';
import { applyMapCamera } from '../map-camera';
import { createGeoMap } from '../map-mount';
import { renderMapSVG } from '../map-renderer';
import { setObserverFactory } from '../visibility';

const size = { width: 680, height: 420 };
const spec: GeoMapSpec = {
  ...geoLabelSpec,
  callouts: [],
  animation: { enter: { trigger: 'mount', duration: 100 } },
  lines: {
    data: [{ x: 10, y: 40, endX: 60, endY: 40 }],
    longitude: { field: 'x', type: 'quantitative' },
    latitude: { field: 'y', type: 'quantitative' },
    longitude2: { field: 'endX', type: 'quantitative' },
    latitude2: { field: 'endY', type: 'quantitative' },
    arrow: true,
  },
};

it('renders fully painted flows without entrance stamps at construction under reduced motion', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }));
  const host = createContainer(size.width, size.height);
  const map = createGeoMap(host, spec, { autoResize: false });
  try {
    const svg = host.querySelector('svg')!;
    expect(svg.querySelector('.oc-map-line-path')?.getAttribute('d')).toBe(
      map.layout.lineMarks[0].shape,
    );
    expect(svg.querySelector('mask, [mask], .oc-map-line[style]')).toBeNull();
    expect(svg.style.getPropertyValue('--oc-line-stagger')).toBe('');
    expect(svg.getAnimations?.({ subtree: true }) ?? []).toEqual([]);
  } finally {
    map.destroy();
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('masks the flow body at GIF frame zero even under reduced motion', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }));
  const frames: string[] = [];
  const rasterize = vi
    .spyOn(mapExport, 'rasterizeSVGToCanvas')
    .mockImplementation(async (markup) => {
      frames.push(markup);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      Object.defineProperty(canvas, 'getContext', {
        value: () => ({ getImageData: () => ({ data: new Uint8ClampedArray(4) }) }),
      });
      return canvas;
    });
  const host = createContainer(size.width, size.height);
  const map = createGeoMap(host, spec, { autoResize: false });
  try {
    const gif = await map.export('gif', { embedFonts: false, fps: 10, durationMs: 100 });
    expect(gif.type).toBe('image/gif');
    // First rasterization seeds the palette with the settled scene.
    const [opening, settled] = frames
      .slice(1)
      .map((markup) => new DOMParser().parseFromString(markup, 'image/svg+xml'));
    const mask = opening.querySelector('mask')!;
    expect(opening.querySelector('.oc-map-line-path')?.getAttribute('mask')).toBe(
      `url(#${mask.id})`,
    );
    expect(mask.querySelector('path')?.getAttribute('style')).toContain('stroke-dashoffset: 1');
    expect(settled.querySelector('.oc-map-line-path')?.getAttribute('mask')).toBeNull();
    expect(settled.querySelector('.oc-map-line-path')?.getAttribute('d')).toBe(
      map.layout.lineMarks[0].shape,
    );
  } finally {
    map.destroy();
    host.remove();
    rasterize.mockRestore();
    vi.unstubAllGlobals();
  }
});

it('samples a hidden first GIF flow frame and clears the dash properties on the static frame', () => {
  const layout = compileGeoMap(spec, size);
  const svg = renderMapSVG(layout, { animate: true });
  svg.classList.remove('oc-animate');
  const sampler = createFrameSampler(svg, layout.animation);
  const path = svg.querySelector<SVGPathElement>('mask path')!;
  const dash = () => [
    path.style.getPropertyValue('stroke-dasharray'),
    path.style.getPropertyValue('stroke-dashoffset'),
  ];
  sampler.apply(0);
  expect(dash()).toEqual(['1', '1']);

  sampler.apply(354); // Halfway through the 60ms reveal starting at 324ms.
  expect(dash()[0]).toBe('1');
  expect(Number(dash()[1])).toBeGreaterThan(0);
  expect(Number(dash()[1])).toBeLessThan(1);

  sampler.apply(null);
  expect(dash()).toEqual(['', '']);
  const paint = (root: Element) =>
    [...root.querySelectorAll('.oc-map-line-path, .oc-map-line-casing')].map((el) => ({
      d: el.getAttribute('d'),
      fill: el.getAttribute('fill'),
      opacity: el.getAttribute('fill-opacity'),
      stroke: el.getAttribute('stroke'),
    }));
  expect(paint(svg)).toEqual(paint(renderMapSVG(layout)));
});

it('clears entrance markup on update, resize and theme changes and exports static SVG during entrance', () => {
  const host = createContainer(size.width, size.height);
  const map = createGeoMap(host, spec, { autoResize: false });
  try {
    expect(host.querySelector('.oc-map-line-path')?.getAttribute('mask')).toMatch(/^url\(#.+\)$/);
    const expectStatic = (root: ParentNode) => {
      expect(root.querySelector('.oc-map-line-path')?.getAttribute('d')).toMatch(/^M.+Z$/);
      expect(root.querySelector('mask, [mask], [style*="--oc-line-stagger"]')).toBeNull();
    };
    expectStatic(new DOMParser().parseFromString(map.export('svg'), 'image/svg+xml'));

    map.update({ ...spec, chrome: { title: 'Updated routes' } });
    expectStatic(host);
    host.style.width = '760px';
    map.resize();
    expectStatic(host);
    map.setTheme({ darkMode: true });
    expectStatic(host);
  } finally {
    map.destroy();
    host.remove();
  }
});

it('snaps a zero-duration GIF flow reveal at its scheduled start', () => {
  const layout = compileGeoMap({ ...spec, animation: { enter: { duration: 0 } } }, size);
  const svg = renderMapSVG(layout, { animate: true });
  const sampler = createFrameSampler(svg, layout.animation);
  const reveal = svg.querySelector<SVGPathElement>('mask path')!;
  const samples = [323, 324, 325].map((time) => {
    sampler.apply(time);
    return reveal.style.getPropertyValue('stroke-dashoffset');
  });
  expect(samples).toEqual(['1', '0', '0']);
});

it('releases mask clipping on the final GIF frame after zoom adds a head and reapplies it on rewind', () => {
  const base = compileGeoMap(spec, size);
  const centerline = 'M 80 120 L 87.5 120';
  const mark = { ...base.lineMarks[0], centerline, head: undefined };
  const options = { width: mark.strokeWidth, startWidth: mark.startWidth, arrow: mark.arrow };
  const layout = { ...base, lineMarks: [{ ...mark, ...flowShapeFromPath(centerline, options) }] };
  const camera = { cx: 80, cy: 120, k: 1.1 };
  const svg = renderMapSVG(layout, { animate: true });
  svg.classList.remove('oc-animate');
  applyMapCamera(svg, camera, layout);
  const sampler = createFrameSampler(svg, layout.animation);
  const paint = [...svg.querySelectorAll('.oc-map-line-casing, .oc-map-line-path')];
  const values = () => paint.map((path) => [path.getAttribute('d'), path.getAttribute('mask')]);
  const { head, shape } = flowShapeFromPath(centerline, { ...options, scale: camera.k });
  expect(head?.[1].x).toBeCloseTo(87.5, 6);
  expect(head?.[1].y).toBeCloseTo(120, 6);
  const url = `url(#${svg.querySelector('.oc-map-lines mask')?.id})`;
  sampler.apply(0);
  expect(values()).toEqual([
    [shape, url],
    [shape, url],
  ]);
  sampler.apply(null);
  expect(values()).toEqual([
    [shape, null],
    [shape, null],
  ]);
  sampler.apply(0);
  expect(values()).toEqual([
    [shape, url],
    [shape, url],
  ]);
});

it('reveals seam fragments in route order in GIF frames and preserves the full staggered end time', () => {
  const base = compileGeoMap(
    {
      ...spec,
      animation: { enter: { duration: 300, stagger: { delay: 75 } } },
    },
    size,
  );
  const mark = base.lineMarks[0];
  const fragments = ['M 500 170 L 540 170', 'M 20 170 L 100 170'];
  const centerline = fragments.join(' ');
  const split = {
    ...mark,
    centerline,
    animationIndex: 1,
    key: 'split',
    ...flowShapeFromPath(centerline, {
      width: mark.strokeWidth,
      startWidth: mark.startWidth,
      arrow: mark.arrow,
    }),
  };
  const layout = { ...base, lineMarks: [mark, split] };
  const svg = renderMapSVG(layout, { animate: true });
  const sampler = createFrameSampler(svg, layout.animation);
  const paths = [...svg.querySelectorAll<SVGPathElement>('[data-line-key="split"] mask path')];
  expect(paths.map((path) => [path.getAttribute('d'), path.getAttribute('pathLength')])).toEqual(
    fragments.map((path) => [path, '1']),
  );
  const offsets = (ms: number) => {
    sampler.apply(ms);
    return paths.map((path) => Number(path.style.getPropertyValue('stroke-dashoffset')));
  };
  expect(offsets(399)).toEqual([1, 1]);
  expect(offsets(429)).toEqual([expect.any(Number), 1]);
  expect(offsets(429)[0]).toBeGreaterThan(0);
  expect(offsets(429)[0]).toBeLessThan(1);
  expect(offsets(459)).toEqual([0, 1]);
  expect(offsets(519)).toEqual([0, expect.any(Number)]);
  expect(offsets(519)[1]).toBeGreaterThan(0);
  expect(offsets(519)[1]).toBeLessThan(1);
  expect(offsets(579)).toEqual([0, 0]);
  expect(sampler.endMs).toBe(579);
});

it('keeps the initial reveal owed across redraws while waiting and drops masks after it starts', () => {
  const fake = createFakeObserver();
  const pageLayout = stubPageLayout();
  setObserverFactory(fake.factory);
  const host = createContainer(size.width, size.height);
  const waitingSpec: GeoMapSpec = { ...spec, animation: { enter: { trigger: 'visible' } } };
  const map = createGeoMap(host, waitingSpec, { autoResize: false });
  const waitingPaint = () => ({
    play: host.querySelector('svg')?.style.getPropertyValue('--oc-play-state'),
    paths: [...host.querySelectorAll('.oc-map-lines [mask]')].map((path) =>
      path.getAttribute('class'),
    ),
  });
  const waiting = { play: 'paused', paths: ['oc-map-line-casing', 'oc-map-line-path'] };
  try {
    expect(waitingPaint()).toEqual(waiting);
    host.style.width = '760px';
    map.resize();
    expect(waitingPaint()).toEqual(waiting);
    map.update({ ...waitingSpec, chrome: { title: 'Updated before visibility' } });
    expect(waitingPaint()).toEqual(waiting);
    map.setTheme({ darkMode: true });
    expect(waitingPaint()).toEqual(waiting);
    fake.fire(host, 0.8, 300);
    expect(waitingPaint()).toEqual({ ...waiting, play: '' });
    map.update({ ...waitingSpec, chrome: { title: 'Updated after the draw starts' } });
    expect(waitingPaint()).toEqual({ play: '', paths: [] });
  } finally {
    map.destroy();
    host.remove();
    setObserverFactory(null);
    pageLayout.mockRestore();
  }
});
