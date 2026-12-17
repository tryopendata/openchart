/**
 * `export('gif')` on a time-encoded map resolves its run length and loop as a chart does:
 * the export options win, else the spec's playback timing.
 *
 * happy-dom can't rasterize, so the rasterizer is replaced by one that returns blank
 * canvases, and gifenc by an encoder that records each written frame.
 */
import {
  adaptTheme,
  type DarkMode,
  type DataRow,
  resolveTheme,
  type TileMapSpec,
} from '@opendata-ai/openchart-core';
import type { GifencEncoder } from 'gifenc';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import * as exportModule from '../export';
import { createGeoMap } from '../map-mount';
import { createTileMap, type TileMapInstance } from '../tilemap-mount';

const { encoder } = vi.hoisted(() => ({
  encoder: {
    writeFrame: vi.fn<GifencEncoder['writeFrame']>(),
    finish: vi.fn(),
    bytes: vi.fn<GifencEncoder['bytes']>(() => new Uint8Array()),
    bytesView: vi.fn<GifencEncoder['bytesView']>(() => new Uint8Array()),
  },
}));

vi.mock('gifenc', () => ({
  GIFEncoder: () => encoder,
  quantize: () => [[0, 0, 0]],
  applyPalette: () => new Uint8Array(),
}));

const RUN_MS = 1000;
const FPS = 10;

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(exportModule, 'rasterizeSVGToCanvas').mockImplementation(async (_svg, w, h, dpi) => {
    const canvas = document.createElement('canvas');
    canvas.width = w * dpi;
    canvas.height = h * dpi;
    canvas.getContext = (() => ({
      fillStyle: '',
      fillRect: () => {},
      getImageData: (_x: number, _y: number, sw: number, sh: number) => ({
        data: new Uint8ClampedArray(sw * sh * 4),
      }),
    })) as unknown as HTMLCanvasElement['getContext'];
    return canvas;
  });
});

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function rows(): DataRow[] {
  return ['CA', 'TX', 'NY'].flatMap((code, index) =>
    ['2020-01-01', '2020-02-01', '2020-03-01'].map((month, period) => ({
      code,
      month,
      rate: (1 + index) * (1 + 4 * period),
    })),
  );
}

function tileSpec(loop: boolean): TileMapSpec {
  return {
    type: 'tilemap',
    data: rows(),
    encoding: {
      state: { field: 'code', type: 'nominal' },
      value: { field: 'rate', type: 'quantitative' },
      time: { field: 'month', type: 'temporal' },
    },
    playback: { autoplay: false, duration: RUN_MS, loop },
  } as TileMapSpec;
}

function mount(spec: TileMapSpec) {
  const container = createContainer(640, 480);
  const map = createTileMap(container, spec, { autoResize: false });
  cleanup.push(() => map.destroy());
  return map;
}

/** GIF repeat of the written frames: 0 loops forever, -1 plays once. */
function writtenRepeat(): unknown {
  return encoder.writeFrame.mock.calls[0]?.[3]?.repeat;
}

describe("a time-encoded map's export('gif')", () => {
  it('loops when the playback loops', async () => {
    await mount(tileSpec(true)).export('gif', { fps: FPS, embedFonts: false });
    expect(writtenRepeat()).toBe(0);
  });

  it('lets the export loop option override the playback', async () => {
    await mount(tileSpec(true)).export('gif', { fps: FPS, loop: false, embedFonts: false });
    expect(writtenRepeat()).toBe(-1);
  });

  it('runs for the playback duration, or the export durationMs when given', async () => {
    await mount(tileSpec(false)).export('gif', { fps: FPS, embedFonts: false });
    expect(encoder.writeFrame).toHaveBeenCalledTimes((RUN_MS / 1000) * FPS + 1);
    encoder.writeFrame.mockClear();

    await mount(tileSpec(false)).export('gif', { fps: FPS, durationMs: 500, embedFonts: false });
    expect(encoder.writeFrame).toHaveBeenCalledTimes(5 + 1);
    expect(writtenRepeat()).toBe(-1);
  });
});

const topology = {
  type: 'Topology',
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: 'CA', properties: { name: 'CA' }, arcs: [[0]] }],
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
};

/** Each map family with publisher-free defaults and a short time run. */
const playbackMaps: Array<
  [string, (host: HTMLElement, darkMode?: DarkMode) => { export: TileMapInstance['export'] }]
> = [
  [
    'tile map',
    (host, darkMode) => createTileMap(host, tileSpec(false), { autoResize: false, darkMode }),
  ],
  [
    'geo map',
    (host, darkMode) =>
      createGeoMap(
        host,
        {
          type: 'map',
          data: rows(),
          geo: { projection: 'mercator', features: topology },
          encoding: {
            key: { field: 'code', type: 'nominal' },
            color: { field: 'rate', type: 'quantitative' },
            time: { field: 'month', type: 'temporal' },
          },
          playback: { autoplay: false, duration: RUN_MS, loop: false },
        } as never,
        { autoResize: false, darkMode },
      ) as unknown as { export: TileMapInstance['export'] },
  ],
];

describe.each(playbackMaps)("a %s playback GIF's frames", (_name, create) => {
  function mountWithPendingInk() {
    const sheet = document.createElement('style');
    // A publisher restyle that no sample has committed: rules aimed at the drawn text and root.
    sheet.textContent =
      '.pending-ink { --oc-text: #246802; } .pending-ink svg, .pending-ink text { fill: #246802; font-family: Pending; }';
    document.head.append(sheet);
    cleanup.push(() => sheet.remove());
    const host = createContainer(640, 480);
    const instance = create(host);
    cleanup.push(() => (instance as unknown as { destroy(): void }).destroy());
    host.classList.add('pending-ink');
    return { host, instance, live: host.querySelector('svg') as SVGSVGElement };
  }

  /** The markup of the settled final frame, as the rasterizer receives it. */
  function finalFrame(): Document {
    const calls = vi.mocked(exportModule.rasterizeSVGToCanvas).mock.calls;
    return new DOMParser().parseFromString(calls.at(-1)![0], 'image/svg+xml');
  }

  /** A root token as a detached viewer computes it: inline beats the embedded sheet. */
  function rootToken(doc: Document, name: string): string {
    const root = doc.documentElement as unknown as SVGElement;
    const inline = root.style.getPropertyValue(name).trim();
    if (inline) return inline;
    let value = '';
    for (const style of doc.querySelectorAll('style')) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(style.textContent ?? '');
      for (const rule of sheet.cssRules)
        if (rule instanceof CSSStyleRule && root.matches(rule.selectorText))
          value = rule.style.getPropertyValue(name).trim() || value;
    }
    return value;
  }

  it('draws committed paint and fonts, not a pending publisher restyle', async () => {
    const { instance } = mountWithPendingInk();
    await instance.export('gif', { fps: FPS, embedFonts: false });
    const frame = finalFrame();
    const markup = new XMLSerializer().serializeToString(frame);
    expect(markup).not.toMatch(/#246802|Pending/);
    expect(rootToken(frame, '--oc-text')).toBe(resolveTheme().colors.text);
  });

  it('embeds the committed fonts, not a pending publisher face', async () => {
    const { host, instance } = mountWithPendingInk();
    const faces = document.createElement('style');
    const face = (family: string) =>
      `@font-face { font-family: ${family}; src: url(data:font/woff2;base64,d09GMgABAAAAAA==) format('woff2'); }`;
    faces.textContent = `${face('Pending')}\n${face('Committed')}`;
    document.head.append(faces);
    cleanup.push(() => faces.remove());
    host.style.setProperty('--oc-font-family', 'Committed');
    (instance as unknown as { refreshTheme(): void }).refreshTheme();
    await instance.export('gif', { fps: FPS });
    const markup = new XMLSerializer().serializeToString(finalFrame());
    const embedded = [...markup.matchAll(/@font-face \{ font-family: '([^']+)'/g)].map((m) => m[1]);
    expect(embedded).toEqual(['Committed']);
    expect(markup).not.toContain('Pending');
  });

  it('lets an explicit theme beat inline publisher tokens on the drawn root', async () => {
    const { instance, live } = mountWithPendingInk();
    live.style.setProperty('--oc-text', '#123456');
    live.style.setProperty('--oc-bg', '#fedcba');
    const theme = resolveTheme({ colors: { text: '#abcdef', background: '#0f1e2d' } });
    await instance.export('gif', { fps: FPS, embedFonts: false, theme });
    const frame = finalFrame();
    expect([rootToken(frame, '--oc-text'), rootToken(frame, '--oc-bg')]).toEqual([
      '#abcdef',
      theme.colors.neutral.surface,
    ]);
    expect(new XMLSerializer().serializeToString(frame)).not.toMatch(/#123456|#fedcba|#246802/);
    expect(live.style.getPropertyValue('--oc-text')).toBe('#123456');
  });

  it('keeps the committed theme over inline publisher tokens without an explicit theme', async () => {
    const { instance, live } = mountWithPendingInk();
    live.style.setProperty('--oc-text', '#123456');
    await instance.export('gif', { fps: FPS, embedFonts: false });
    expect(rootToken(finalFrame(), '--oc-text')).toBe(resolveTheme().colors.text);
  });

  /** Restyle the map's roles, root and host tokens on the page after the map rendered. */
  function restyleMap(host: HTMLElement) {
    const sheet = document.createElement('style');
    sheet.textContent = `
      .pending-restyle { --oc-text: #246802; --oc-font-family: Pending; }
      .pending-restyle svg, .pending-restyle svg * {
        font-size: 31px; font-weight: 900; letter-spacing: 7px; opacity: 0.3;
        fill: #246802; stroke: #246802; font-family: Pending; direction: rtl;
      }`;
    document.head.append(sheet);
    host.classList.add('pending-restyle');
    return () => {
      sheet.remove();
      host.classList.remove('pending-restyle');
    };
  }

  it.each([
    ['light', 'off', undefined],
    ['dark', 'force', undefined],
    ['explicitly themed', 'off', resolveTheme({ colors: { text: '#abcdef' } })],
  ] as const)('leaves a %s GIF as the map committed it', async (_mode, darkMode, theme) => {
    const host = createContainer(640, 480);
    const instance = create(host, darkMode);
    cleanup.push(() => (instance as unknown as { destroy(): void }).destroy());
    const exportFinal = async () => {
      await instance.export('gif', { fps: FPS, embedFonts: false, theme });
      return new XMLSerializer().serializeToString(finalFrame());
    };
    const committed = await exportFinal();
    const restore = restyleMap(host);
    try {
      const restyled = await exportFinal();
      expect(restyled).toBe(committed);
      expect(restyled).not.toMatch(
        /#246802|31px|font-weight: 900|letter-spacing: 7px|opacity: 0\.3|Pending|rtl/,
      );
    } finally {
      restore();
    }
    const ink = theme ?? (darkMode === 'force' ? adaptTheme(resolveTheme()) : resolveTheme());
    expect(rootToken(finalFrame(), '--oc-text')).toBe(ink.colors.text);
  });
});
