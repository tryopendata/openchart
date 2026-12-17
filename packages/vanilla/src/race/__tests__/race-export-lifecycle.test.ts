import { describe, expect, it, vi } from 'vitest';
import * as svgExport from '../../export';
import {
  applyPalette,
  canvasFrame,
  encoder,
  frames,
  host,
  mount,
  pauseNextRaster,
  quantize,
  spec,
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
  it('leaves the paused playhead, speed, focus and mounted DOM intact', async () => {
    const instance = mount();
    instance.seek(1.25);
    instance.setSpeed(2);
    const scrubber = host.querySelector('input');
    scrubber?.focus();
    const state = instance.getState();
    const markup = host.innerHTML;
    const records: MutationRecord[] = [];
    const mutations = new MutationObserver((changes) => records.push(...changes));
    mutations.observe(host, {
      attributes: true,
      childList: true,
      characterData: true,
      subtree: true,
    });
    try {
      await instance.export('gif', { fps: 2 });
      expect(instance.getState()).toEqual(state);
      expect(host.innerHTML).toBe(markup);
      expect(document.activeElement).toBe(scrubber);
      expect([...records, ...mutations.takeRecords()]).toHaveLength(0);
    } finally {
      mutations.disconnect();
    }
  });

  it('keeps playing while the detached frame rasterizes', async () => {
    const instance = mount({ ...spec, race: { ...spec.race, step: 5000 } });
    const { promise: started, resolve: rasterStarted } = Promise.withResolvers<void>();
    const { promise: pausedRaster, resolve: releaseRaster } = Promise.withResolvers<void>();
    vi.mocked(svgExport.rasterizeSVGToCanvas).mockImplementationOnce(async () => {
      rasterStarted();
      await pausedRaster;
      return canvasFrame(document);
    });
    const liveSVG = host.querySelector('svg.oc-race');
    instance.seek(0.5);
    instance.play();
    const before = instance.getState();
    const markup = liveSVG?.outerHTML;
    const exporting = instance.export('gif', { fps: 0.2 });
    try {
      expect(instance.getState()).toEqual(before);
      expect(liveSVG?.outerHTML).toBe(markup);
      await Promise.race([started, exporting]);
      const start = instance.getState().t;
      expect(start).toBeGreaterThanOrEqual(before.t);
      await vi.waitFor(() => expect(instance.getState().t).toBeGreaterThan(start));
      expect(instance.getState().playing).toBe(true);
      expect(host.querySelector('svg.oc-race')).toBe(liveSVG);
    } finally {
      releaseRaster();
      await exporting;
    }
    expect(instance.getState().playing).toBe(true);
    expect(frames[0].querySelector('.oc-race-period')?.textContent).toBe('2022');
  });

  it('resolves concurrent exports independently without touching the live DOM', async () => {
    vi.doMock('gifenc', () => ({
      GIFEncoder() {
        const delays: number[] = [];
        return {
          ...encoder,
          writeFrame(
            _pixels: Uint8Array,
            _width: number,
            _height: number,
            frame?: { delay?: number },
          ) {
            delays.push(frame?.delay ?? 0);
          },
          bytesView: () => new TextEncoder().encode(delays.join(',')),
        };
      },
      quantize,
      applyPalette,
    }));
    const instance = mount();
    instance.seek(1);
    const state = instance.getState();
    const live = host.innerHTML;
    const firstRaster = pauseNextRaster();
    const first = instance.export('gif', { fps: 2 });
    await Promise.race([firstRaster.started, first]);
    const secondRaster = pauseNextRaster();
    const second = instance.export('gif', { fps: 5 });
    try {
      await Promise.race([secondRaster.started, second]);
      secondRaster.release();
      expect(await (await second).text()).toBe('200,200,200,200,200,1500');
      firstRaster.release();
      expect(await (await first).text()).toBe('500,500,1500');
      expect(instance.getState()).toEqual(state);
      expect(host.innerHTML).toBe(live);
    } finally {
      firstRaster.release();
      secondRaster.release();
      await Promise.allSettled([first, second]);
      vi.doMock('gifenc', () => ({ GIFEncoder: () => encoder, quantize, applyPalette }));
    }
  });

  it('finishes from the original snapshot after an update during rasterization', async () => {
    const instance = mount();
    const raster = pauseNextRaster();
    const exporting = instance.export('gif', { fps: 2 });
    try {
      await Promise.race([raster.started, exporting]);
      instance.update({ ...spec, mark: 'line', chrome: { title: 'Updated' } });
      expect(host.querySelector('.oc-race-line')).toBeTruthy();
      expect(host.querySelector('.oc-title')?.textContent).toBe('Updated');
      raster.release();
      expect((await exporting).type).toBe('image/gif');
      expect(frames.map((frame) => frame.querySelector('.oc-race-period')?.textContent)).toEqual([
        '2022',
        '2023',
        '2024',
      ]);
      expect(frames.map((frame) => frame.querySelector('.oc-title')?.textContent)).toEqual(
        Array(3).fill('Annual standings'),
      );
      expect(host.querySelector('.oc-race-line')).toBeTruthy();
      expect(host.querySelector('.oc-race-period')).toBeNull();
    } finally {
      raster.release();
      await Promise.allSettled([exporting]);
    }
  });

  it('rejects both in-flight exports when destroyed and stops encoding', async () => {
    const instance = mount();
    const firstRaster = pauseNextRaster();
    const first = instance.export('gif', { fps: 2 });
    await Promise.race([firstRaster.started, first]);
    const secondRaster = pauseNextRaster();
    const second = instance.export('gif', { fps: 5 });
    const pending = Promise.allSettled([first, second]);
    try {
      await Promise.race([secondRaster.started, second]);
      instance.destroy();
      expect(await pending).toEqual(
        Array(2).fill({
          status: 'rejected',
          reason: new Error('Race was destroyed during GIF export'),
        }),
      );
      expect(host.children).toHaveLength(0);
    } finally {
      firstRaster.release();
      secondRaster.release();
      // Let the in-flight raster unwound by abort finish its promise continuations.
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    expect(encoder.writeFrame).not.toHaveBeenCalled();
    expect(frames).toHaveLength(0);
  });
});
