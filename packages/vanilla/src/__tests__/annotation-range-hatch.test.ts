/** Verify the paint each band references in the live chart and the scenes sent to export. */
import type { ChartSpec, RangeAnnotation } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { singleSeriesLineSpec } from '../__test-fixtures__/specs';
import { type ChartInstance, createChart } from '../mount';
import { updateAnnotationGeometry } from '../renderers/annotations';
import { runTransition } from '../transition';
import {
  compile,
  compileAndRender,
  runToCompletion,
  setupRafMock,
} from './transition.test-support';

const forecast: RangeAnnotation = {
  type: 'range',
  x1: '2021-01-01',
  x2: '2022-01-01',
  fillPattern: 'hatch',
};
const spec: ChartSpec = { ...singleSeriesLineSpec, annotations: [forecast], animation: false };
const charts: ChartInstance[] = [];

afterEach(() => {
  for (const chart of charts.splice(0)) chart.destroy();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function mount(input = spec) {
  const host = createContainer();
  const chart = createChart(host, input, { autoResize: false });
  charts.push(chart);
  return { host, chart };
}

function checkHatches(root: ParentNode, strokes: [string, number][]) {
  const patterns = Array.from(root.querySelectorAll('defs > pattern'));
  const ids = patterns.map((pattern) => pattern.id);
  expect(
    Array.from(root.querySelectorAll('rect.oc-annotation-range'), (rect) => [
      rect.getAttribute('fill'),
      rect.getAttribute('fill-opacity'),
    ]),
  ).toEqual(ids.map((id) => [`url(#${id})`, null]));
  expect(
    patterns.map((pattern) => {
      expect(pattern.id).toBeTruthy();
      expect(
        ['patternUnits', 'width', 'height', 'patternTransform'].map((k) => pattern.getAttribute(k)),
      ).toEqual(['userSpaceOnUse', '6', '6', 'rotate(45)']);
      const line = pattern.querySelector('line')!;
      expect(Array.from(pattern.children, (el) => el.localName)).toEqual(['line']);
      expect(['x1', 'y1', 'x2', 'y2', 'stroke-width'].map((k) => line.getAttribute(k))).toEqual([
        '3',
        '0',
        '3',
        '6',
        '1.2',
      ]);
      return [
        line.getAttribute('stroke'),
        Number.parseFloat(line.getAttribute('stroke-opacity') ?? ''),
      ];
    }),
  ).toEqual(strokes);
  return ids;
}

it('scopes identical bands independently across ranges, charts and theme changes', () => {
  const pair = {
    ...spec,
    annotations: [forecast, { ...forecast, x1: '2020-01-01', x2: '2021-01-01' }],
  };
  const first = mount(pair);
  const second = mount(pair);
  const light: [string, number][] = [
    ['#09090b', 0.13],
    ['#09090b', 0.13],
  ];
  const ids = [...checkHatches(first.host, light), ...checkHatches(second.host, light)];
  expect([...new Set(ids)]).toEqual(ids);
  first.chart.setTheme({ darkMode: 'force' });
  first.chart.refreshTheme();
  first.chart.resize();
  checkHatches(first.host, [
    ['#fafafa', 0.2],
    ['#fafafa', 0.2],
  ]);
  checkHatches(second.host, light);
});

it('reuses the same paint as geometry moves and restores flat paint on update', () => {
  const band = { ...forecast, fill: '#086592', opacity: 0.18 };
  const { host, chart } = mount({ ...spec, annotations: [band] });
  const group = host.querySelector<SVGElement>('g.oc-annotation-range')!;
  const note = chart.layout.annotations[0];
  const ids = checkHatches(host, [['#086592', 0.36]]);
  for (const x of [72, 89]) {
    updateAnnotationGeometry(group, { ...note, rect: { ...note.rect!, x } });
    expect(Number(host.querySelector('.oc-annotations-under rect')!.getAttribute('x'))).toBeCloseTo(
      x,
    );
    expect(checkHatches(host, [['#086592', 0.36]])).toEqual(ids);
  }
  chart.update({ ...spec, annotations: [{ ...band, fillPattern: 'none' }] });
  const flat = host.querySelector('rect.oc-annotation-range')!;
  expect([
    flat.getAttribute('fill'),
    flat.getAttribute('fill-opacity'),
    host.querySelector('pattern'),
  ]).toEqual(['#086592', '0.18', null]);
});

it('keeps the destination hatch while the chart tweens the band from its old position', () => {
  setupRafMock();
  const prevLayout = compile({ ...spec, annotations: [{ ...forecast, x1: '2020-01-01' }] });
  const { svg, layout: nextLayout } = compileAndRender({
    ...spec,
    animation: true,
    annotations: [{ ...forecast, fill: '#086592' }],
  });
  const ids = checkHatches(svg, [['#086592', 0.2]]);
  runTransition({ svg, prevLayout, nextLayout, animation: nextLayout.animation!, onComplete() {} });
  const x = () => Number(svg.querySelector('rect.oc-annotation-range')!.getAttribute('x'));
  expect(x()).toBeCloseTo(prevLayout.annotations[0].rect!.x);
  expect(checkHatches(svg, [['#086592', 0.2]])).toEqual(ids);
  runToCompletion();
  expect(x()).toBeCloseTo(nextLayout.annotations[0].rect!.x);
  expect(checkHatches(svg, [['#086592', 0.2]])).toEqual(ids);
});

it('gives each detached facet its own horizontal hatch and bounds stroke opacity', () => {
  const { host } = mount({
    ...spec,
    mark: 'line',
    data: ['A', 'B'].flatMap((group) => spec.data.map((row) => ({ ...row, group }))),
    encoding: {
      x: { field: 'date', type: 'temporal' },
      y: { field: 'value', type: 'quantitative' },
      facet: { field: 'group', type: 'nominal', columns: 2 },
    },
    annotations: [{ type: 'range', y1: 14, y2: 17, fillPattern: 'hatch', opacity: 0.8 }],
  });
  const ids = checkHatches(host, [
    ['#09090b', 1],
    ['#09090b', 1],
  ]);
  expect(ids[0]).not.toBe(ids[1]);
});

function parse(svg: string) {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

it('includes the authored hatch and its reference in settled SVG', () => {
  const { chart } = mount({ ...spec, annotations: [{ ...forecast, fill: '#086592', opacity: 0 }] });
  checkHatches(parse(chart.export('svg')), [['#086592', 0]]);
});

// happy-dom has no image decoder. Inspect the exact SVG each canvas would receive.
function captureRasterSources() {
  const sources: Blob[] = [];
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    sources.push(blob as Blob);
    return 'blob:range-export';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.stubGlobal(
    'Image',
    class {
      onload?: () => void;
      set src(_url: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    scale() {},
    drawImage() {},
    fillRect() {},
    getImageData: (_x: number, _y: number, width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type) => {
    callback(new Blob(['encoded'], { type }));
  });
  return sources;
}

it('sends a self-contained hatch to the PNG rasterizer', async () => {
  const { chart } = mount();
  const sources = captureRasterSources();
  const png = await chart.export('png', { embedFonts: false });
  expect(png.type).toBe('image/png');
  checkHatches(parse(await sources[0].text()), [['#09090b', 0.13]]);
});

it('fades the band with its hatch intact in the GIF frame clones', async () => {
  const { chart } = mount({ ...spec, animation: true });
  const sources = captureRasterSources();
  const gif = await chart.export('gif', { embedFonts: false, dpi: 1, fps: 2, durationMs: 1000 });
  expect(gif.type).toBe('image/gif');
  const frames = await Promise.all(sources.map(async (blob) => parse(await blob.text())));
  for (const frame of frames) checkHatches(frame, [['#09090b', 0.13]]);
  const opacity = (frame: Document) =>
    frame.querySelector<SVGElement>('.oc-annotations-under > rect.oc-annotation-range')!.style
      .opacity;
  expect([opacity(frames[1]), opacity(frames.at(-1)!)]).toEqual(['0', '']);
});
