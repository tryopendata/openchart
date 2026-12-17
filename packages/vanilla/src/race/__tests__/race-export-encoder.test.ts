/** Race GIF encoding at the gifenc boundary: a missing or failing peer, and the delta frames it writes. */
import { createRequire, registerHooks } from 'node:module';
import { describe, expect, it, vi } from 'vitest';
import * as svgExport from '../../export';
import { exportGIF } from '../../export-gif';
import {
  applyPalette,
  canvasFrame,
  encoder,
  frames,
  host,
  mount,
  quantize,
  useRaceExport,
} from './race-export.test-support';

vi.mock('gifenc', async () => {
  const fake = await import('./race-export.test-support');
  return {
    GIFEncoder: () => fake.encoder,
    quantize: fake.quantize,
    applyPalette: fake.applyPalette,
  };
});

useRaceExport();

describe('race GIF export', () => {
  it('reports how to install the missing optional GIF dependency', async () => {
    vi.doUnmock('gifenc');
    const hook = registerHooks({
      resolve(specifier, context, next) {
        if (specifier === 'gifenc' || specifier.includes('/node_modules/gifenc/')) {
          throw Object.assign(new Error('Cannot find package gifenc'), {
            code: 'ERR_MODULE_NOT_FOUND',
          });
        }
        return next(specifier, context);
      },
    });
    try {
      await expect(mount().export('gif')).rejects.toThrow(
        "GIF export requires the optional 'gifenc' peer dependency. Install it: npm install gifenc",
      );
      expect(frames).toHaveLength(0);
    } finally {
      hook.deregister();
      vi.doMock('gifenc', () => ({ GIFEncoder: () => encoder, quantize, applyPalette }));
    }
  });

  it('writes offset delta rectangles and gives unchanged pixels a transparent index', async () => {
    // The missing-peer test exercises and caches a failed ESM import. Use the
    // published CommonJS entry to verify the actual bytes independently of it.
    const { GIFEncoder }: typeof import('gifenc') = createRequire(import.meta.url)('gifenc');
    const real = GIFEncoder();
    const offsets: number[] = [];
    encoder.writeFrame.mockImplementation((...args) => {
      offsets.push(real.bytesView().length);
      real.writeFrame(...args);
    });
    encoder.bytesView.mockImplementation(real.bytesView);
    encoder.bytes.mockImplementation(real.bytes);
    encoder.finish.mockImplementation(real.finish);
    const first = new Uint8Array(16);
    const next = first.slice();
    next[5] = 1;
    next[15] = 1;
    applyPalette.mockReturnValueOnce(first).mockReturnValueOnce(next).mockReturnValueOnce(next);
    const rasterize = vi.mocked(svgExport.rasterizeSVGToCanvas);
    const rasterizeSVG = rasterize.getMockImplementation();
    rasterize.mockImplementation(async (...args) => {
      if (args[2] === 1 && rasterizeSVG) return rasterizeSVG(...args);
      return canvasFrame(document, args[4], new Uint8ClampedArray(64), 4, 4);
    });
    try {
      const bytes = new DataView(await (await mount().export('gif', { fps: 2 })).arrayBuffer());
      const [, diff, still] = encoder.writeFrame.mock.calls;
      const key = diff[3]?.transparentIndex;
      if (key === undefined) throw new Error('Expected a transparent delta frame');
      expect(diff.slice(0, 3)).toEqual([
        new Uint8Array([1, key, key, key, key, key, key, key, 1]),
        3,
        3,
      ]);
      expect(diff[3]).toMatchObject({ transparent: true, dispose: 1 });
      expect(bytes.getUint8(offsets[1] + 8)).toBe(0x2c);
      expect(bytes.getUint16(offsets[1] + 9, true)).toBe(1);
      expect(bytes.getUint16(offsets[1] + 11, true)).toBe(1);
      expect(still.slice(0, 3)).toEqual([new Uint8Array([key]), 1, 1]);
      expect(still[3]).toMatchObject({ delay: 1500, transparent: true, dispose: 1 });
    } finally {
      encoder.writeFrame.mockReset();
      encoder.bytesView.mockReset();
      encoder.bytes.mockReset();
      encoder.finish.mockReset();
    }
  });

  it('keeps an existing chart encoder initialization failure distinct from a missing peer', async () => {
    const failure = new Error('Module evaluation failed', {
      cause: new Error('Failed to fetch resources'),
    });
    vi.doMock('gifenc', () => {
      throw failure.cause;
    });
    try {
      mount();
      const svg = host.querySelector('svg');
      if (!svg) throw new Error('Expected the chart SVG');
      await expect(exportGIF(svg, undefined)).rejects.toThrow(
        'GIF export failed to load the gifenc encoder',
      );
      expect(frames).toHaveLength(0);
    } finally {
      vi.doMock('gifenc', () => ({ GIFEncoder: () => encoder, quantize, applyPalette }));
    }
  });
});
