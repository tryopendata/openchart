import { resolveTheme } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createBarList } from '../barlist-mount';
import { ExportFormatUnsupportedError } from '../export';
import { VECTOR_EXPORT_MAX_POINTS } from '../export-canvas';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createSankey } from '../sankey-mount';
import { type CanvasStub, stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { createTileMap } from '../tilemap-mount';

const rows = [
  { name: 'Alpha', value: 10 },
  { name: 'Beta', value: 20 },
];
const chrome = { title: 'Exported evidence' };
const authoredTheme = { colors: { text: '#654321' } };
const families = [
  {
    name: 'barlist',
    mount: (container: HTMLElement, themed = true) =>
      createBarList(
        container,
        {
          type: 'barlist',
          data: rows,
          chrome,
          theme: themed ? authoredTheme : undefined,
          animation: false,
          encoding: {
            label: { field: 'name', type: 'nominal' },
            value: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ),
  },
  {
    name: 'map',
    mount: (container: HTMLElement, themed = true) =>
      createGeoMap(
        container,
        {
          type: 'map',
          data: rows,
          chrome,
          theme: themed ? authoredTheme : undefined,
          animation: false,
          geo: {
            projection: 'mercator',
            features: {
              type: 'Topology',
              objects: {
                regions: {
                  type: 'GeometryCollection',
                  geometries: [
                    { type: 'Polygon', id: 'Alpha', properties: { name: 'Alpha' }, arcs: [[0]] },
                  ],
                },
              },
              arcs: [
                [
                  [0, 0],
                  [0, 1],
                  [1, 1],
                  [1, 0],
                  [0, 0],
                ],
              ],
            },
          },
          encoding: {
            key: { field: 'name', type: 'nominal' },
            color: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ),
  },
  {
    name: 'sankey',
    mount: (container: HTMLElement, themed = true) =>
      createSankey(
        container,
        {
          type: 'sankey',
          data: [{ from: 'Alpha', to: 'Beta', value: 10 }],
          chrome,
          theme: themed ? authoredTheme : undefined,
          animation: false,
          encoding: {
            source: { field: 'from', type: 'nominal' },
            target: { field: 'to', type: 'nominal' },
            value: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ),
  },
  {
    name: 'tilemap',
    mount: (container: HTMLElement, themed = true) =>
      createTileMap(
        container,
        {
          type: 'tilemap',
          data: [{ state: 'CA', value: 10 }],
          chrome,
          theme: themed ? authoredTheme : undefined,
          animation: false,
          encoding: {
            state: { field: 'state', type: 'nominal' },
            value: { field: 'value', type: 'quantitative' },
          },
        },
        { autoResize: false },
      ),
  },
];
const formats = ['svg', 'svg-with-fonts', 'png', 'jpg', 'webp'] as const;
let canvas: CanvasStub;
let rasterSources: Blob[];
const cleanup: Array<() => void> = [];

beforeEach(() => {
  canvas = stubCanvas2D();
  rasterSources = [];
  // happy-dom has no image decoder or raster encoder. Keep the full export
  // pipeline and inspect the real SVG blob handed to the browser decoder.
  vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
    rasterSources.push(blob as Blob);
    return 'blob:export-test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.stubGlobal(
    'Image',
    class {
      onload?: () => void;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  // The returned blob carries the encoder input, so tests read it from the public result.
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback, type, quality) => {
    callback(new Blob([`${type};${quality}`], { type }));
  });
});
afterEach(() => {
  for (const destroy of cleanup.splice(0)) destroy();
  canvas.restore();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

/** Read the self-contained root token cascade, without the host stylesheet. */
function exportedTextToken(svg: SVGElement): string {
  const inline = svg.style.getPropertyValue('--oc-text');
  if (inline) return inline.trim();
  let value = '';
  for (const style of svg.querySelectorAll('style')) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(style.textContent ?? '');
    for (const rule of sheet.cssRules) {
      if (rule instanceof CSSStyleRule && svg.matches(rule.selectorText)) {
        value = rule.style.getPropertyValue('--oc-text').trim() || value;
      }
    }
  }
  return value;
}

for (const family of families) {
  describe(`${family.name} public exports`, () => {
    it('preserves host stylesheet tokens when the spec leaves them unauthored', async () => {
      const container = createContainer();
      container.classList.add('host-theme');
      const style = document.createElement('style');
      style.textContent = '.host-theme { --oc-text: #135790; }';
      document.head.appendChild(style);
      cleanup.push(() => style.remove());
      const instance = family.mount(container, false);
      cleanup.push(() => instance.destroy());
      expect(getComputedStyle(container).getPropertyValue('--oc-text')).toBe('#135790');
      const serialized = await instance.export('svg');
      const svg = new DOMParser().parseFromString(serialized as string, 'image/svg+xml')
        .documentElement as unknown as SVGElement;
      expect(exportedTextToken(svg)).toBe('#135790');
    });

    it.each(
      formats,
    )('keeps the accepted spec ink in %s despite a later edit on the drawn SVG', async (format) => {
      const container = createContainer();
      const instance = family.mount(container);
      cleanup.push(() => instance.destroy());
      const live = container.querySelector('svg') as SVGElement;
      live.style.setProperty('--oc-text', '#123456');
      const before = live.outerHTML;
      const result = await instance.export(format, { embedFonts: false });
      const serialized = typeof result === 'string' ? result : await rasterSources.at(-1)!.text();
      const svg = new DOMParser().parseFromString(serialized, 'image/svg+xml')
        .documentElement as unknown as SVGElement;
      expect(exportedTextToken(svg)).toBe('#654321');
      expect(svg.querySelectorAll('style[data-oc-theme]')).toHaveLength(1);
      expect(svg.querySelector('style')?.textContent).toContain('.oc-title');
      expect(live.outerHTML).toBe(before);
    });

    it.each(
      formats,
    )('lets an explicit export theme override authored and host tokens in %s', async (format) => {
      const container = createContainer();
      const instance = family.mount(container);
      cleanup.push(() => instance.destroy());
      const live = container.querySelector('svg') as SVGElement;
      live.style.setProperty('--oc-text', '#123456');
      const result = await instance.export(format, {
        embedFonts: false,
        theme: resolveTheme({ colors: { text: '#abcdef' } }),
      });
      const serialized = typeof result === 'string' ? result : await rasterSources.at(-1)!.text();
      const svg = new DOMParser().parseFromString(serialized, 'image/svg+xml')
        .documentElement as unknown as SVGElement;
      expect(exportedTextToken(svg)).toBe('#abcdef');
      expect(svg.querySelectorAll('style[data-oc-theme]')).toHaveLength(1);
      expect(live.style.getPropertyValue('--oc-text')).toBe('#123456');
    });
  });
}

const webpFamilies = [
  ...families,
  {
    name: 'chart',
    mount: (container: HTMLElement) =>
      createChart(
        container,
        {
          mark: 'line',
          data: [
            { year: '2020', value: 1 },
            { year: '2021', value: 2 },
          ],
          chrome,
          animation: false,
          encoding: {
            x: { field: 'year', type: 'temporal' },
            y: { field: 'value', type: 'quantitative' },
          },
        },
        { width: 400, height: 300, autoResize: false },
      ),
  },
];

describe('WebP export', () => {
  it.each(webpFamilies)('$name resolves a WebP blob with its transparency kept', async (family) => {
    const container = createContainer();
    const instance = family.mount(container);
    cleanup.push(() => instance.destroy());
    const blob = (await instance.export('webp', { embedFonts: false, quality: 0.8 })) as Blob;
    expect({ type: blob.type, encoded: await blob.text() }).toEqual({
      type: 'image/webp',
      encoded: 'image/webp;0.8',
    });
    // Unlike JPG, nothing paints an opaque background before the figure.
    expect(canvas.callsTo('fillRect')).toEqual([]);
  });

  it('folds canvas-mode marks back in as vectors before rasterizing', async () => {
    const points = VECTOR_EXPORT_MAX_POINTS + 1;
    // happy-dom has no toDataURL; without one every export bails to vectors and this passes
    // on the wrong path. A 1x1 PNG lets the raster-marks path run, as it does in a browser.
    const proto = HTMLCanvasElement.prototype as unknown as { toDataURL?: () => string };
    const original = proto.toDataURL;
    proto.toDataURL = () =>
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    cleanup.push(() => {
      if (original) proto.toDataURL = original;
      else delete proto.toDataURL;
    });
    const container = createContainer();
    const chart = createChart(
      container,
      {
        mark: 'point',
        data: Array.from({ length: points }, (_, i) => ({ id: `p${i}`, x: i, y: (i * 7) % 100 })),
        encoding: {
          x: { field: 'x', type: 'quantitative' },
          y: { field: 'y', type: 'quantitative' },
          key: { field: 'id', type: 'nominal' },
        },
      },
      { width: 600, height: 400, renderer: 'canvas', autoResize: false },
    );
    cleanup.push(() => chart.destroy());
    // The SVG export of the same chart takes the raster-marks path, so the WebP result below
    // is vector only because WebP asks for it.
    expect(chart.export('svg')).toContain('<image');
    await chart.export('webp', { embedFonts: false });
    const svg = new DOMParser().parseFromString(
      await rasterSources.at(-1)!.text(),
      'image/svg+xml',
    ).documentElement;
    expect({
      images: svg.querySelectorAll('image').length,
      points: svg.querySelectorAll('circle.oc-mark-point').length,
    }).toEqual({ images: 0, points });
    // One point past the vector limit means thousands of marks, which passes 5s on a busy machine.
  }, 20_000);

  it.each([
    ['a PNG', new Blob(['png'], { type: 'image/png' }), 'image/png'],
    ['an untyped blob', new Blob(['raw']), ''],
  ])('refuses with a typed error when the browser hands back %s', async (_, result, received) => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback) => {
      callback(result);
    });
    const container = createContainer();
    const instance = families[0].mount(container);
    cleanup.push(() => instance.destroy());
    const refusal = await instance.export('webp', { embedFonts: false }).catch((error) => error);
    expect(refusal).toBeInstanceOf(ExportFormatUnsupportedError);
    expect({ ...refusal, message: refusal.message }).toEqual({
      name: 'ExportFormatUnsupportedError',
      format: 'webp',
      received,
      message: `This browser cannot encode WebP: canvas.toBlob returned ${received || 'an untyped blob'}. Export PNG instead.`,
    });
  });

  it('rejects when the browser returns no blob', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((callback) => {
      callback(null);
    });
    const container = createContainer();
    const instance = families[0].mount(container);
    cleanup.push(() => instance.destroy());
    const refusal = await instance.export('webp', { embedFonts: false }).catch((error) => error);
    expect(refusal).not.toBeInstanceOf(ExportFormatUnsupportedError);
    expect(refusal).toEqual(new Error('Canvas toBlob returned null'));
  });
});
