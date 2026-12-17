/**
 * Shared harness for the race mount suites: a host whose measured size each suite controls, a
 * held animation-frame queue, a resize observer the test delivers by hand, and DOM queries for
 * the rendered race. Each suite calls `useRaceHost()` at file scope.
 */

import type { RaceSpec } from '@opendata-ai/openchart-core';
import type { Window as HappyWindow } from 'happy-dom';
import { afterEach, beforeEach, type Mock, onTestFinished, vi } from 'vitest';
import { createFakeObserver, stubPageLayout } from '../../__test-fixtures__/visibility';
import { createRace, type RaceInstance, type RaceMountOptions } from '../../race-mount';
import { setObserverFactory } from '../../visibility';

declare global {
  interface Window {
    happyDOM: HappyWindow['happyDOM'];
  }
}

export const spec: RaceSpec = {
  type: 'race',
  mark: 'bar',
  data: [
    { key: 'A', year: 2020, value: 100 },
    { key: 'B', year: 2020, value: 40 },
    { key: 'C', year: 2020, value: 20 },
    { key: 'A', year: 2021, value: 80 },
    { key: 'B', year: 2021, value: 130 },
    { key: 'C', year: 2021, value: 20 },
    { key: 'A', year: 2022, value: 60 },
    { key: 'B', year: 2022, value: 200 },
    { key: 'C', year: 2022, value: 20 },
  ],
  encoding: {
    time: { field: 'year', type: 'ordinal' },
    key: { field: 'key', type: 'nominal' },
    value: { field: 'value', type: 'quantitative' },
  },
  race: { top: 2, duration: 2000, swap: 0, autoplay: false },
  chrome: { title: 'Annual standings' },
};

export let host: HTMLDivElement;
export let race: RaceInstance | undefined;
let frameId: number;
export const frames = new Map<number, FrameRequestCallback>();
export const resizeObservers = new Map<Element, () => void>();
export const activeResizeObservers = new Set<ResizeObserver>();

class TestResizeObserver extends ResizeObserver {
  private target?: Element;

  constructor(private readonly deliver: ResizeObserverCallback) {
    super(deliver);
  }

  override observe(target: Element) {
    this.target = target;
    activeResizeObservers.add(this);
    resizeObservers.set(target, () => {
      const contentRect = target.getBoundingClientRect();
      const size = { inlineSize: contentRect.width, blockSize: contentRect.height };
      this.deliver(
        [
          {
            target,
            contentRect,
            borderBoxSize: [size],
            contentBoxSize: [size],
            devicePixelContentBoxSize: [size],
          },
        ],
        this,
      );
    });
  }

  override disconnect() {
    if (this.target) resizeObservers.delete(this.target);
    activeResizeObservers.delete(this);
  }
}

/** The measured content size a suite gives its host, read on every layout query. */
export interface HostSize {
  read(): readonly [width: number, height: number];
  /** Back to an unmeasured host (0 by 0) before each test. */
  reset(): void;
}

/**
 * Registers the per-test host, frame queue and observer stubs, and their teardown, at file scope.
 * The suite keeps its own `width` and `height` so a test can assign them directly.
 */
export function useRaceHost(size: HostSize) {
  beforeEach(() => {
    host = document.createElement('div');
    document.body.append(host);
    size.reset();
    vi.spyOn(host, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(0, 0, ...size.read()),
    );
    vi.spyOn(host, 'clientWidth', 'get').mockImplementation(() => size.read()[0]);
    vi.spyOn(host, 'clientHeight', 'get').mockImplementation(() => size.read()[1]);
    frameId = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      frames.set(++frameId, cb);
      return frameId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.stubGlobal('ResizeObserver', TestResizeObserver);
  });

  afterEach(() => {
    race?.destroy();
    race = undefined;
    host.remove();
    frames.clear();
    resizeObservers.clear();
    activeResizeObservers.clear();
    window.happyDOM.settings.device.prefersReducedMotion = 'no-preference';
    setObserverFactory(null);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}

export function mount(nextSpec = spec, options?: RaceMountOptions): RaceInstance {
  race = createRace(host, nextSpec, options);
  return race;
}

export function tick(now: number) {
  for (const [id, callback] of [...frames]) {
    if (frames.delete(id)) callback(now);
  }
}

export function rowKeys() {
  return Array.from(
    host.querySelectorAll('.oc-race-rows [data-key]:not([display="none"])'),
    (row) => row.getAttribute('data-key'),
  );
}

export function button() {
  return host.querySelector('button')!;
}

export function scrub() {
  return host.querySelector('input[type="range"]')!;
}

export function svg() {
  return host.querySelector('svg.oc-race')!;
}

export function graphic() {
  return svg().querySelector('.oc-graphic[role="img"]')!;
}

export function liveRegion() {
  return host.querySelector('[aria-live="polite"]');
}

export function observeVisibility() {
  const intersection = createFakeObserver();
  stubPageLayout();
  setObserverFactory(intersection.factory);
  return intersection;
}

export function stubFonts(loaded = false) {
  const before = Object.getOwnPropertyDescriptor(document, 'fonts');
  let resolve!: () => void;
  const ready = new Promise<void>((settle) => {
    resolve = settle;
  });
  const check: Mock<() => boolean> = vi.fn(() => loaded);
  Object.defineProperty(document, 'fonts', { configurable: true, value: { check, ready } });
  onTestFinished(() => {
    if (before) Object.defineProperty(document, 'fonts', before);
    else Reflect.deleteProperty(document, 'fonts');
  });
  return { ready, resolve, check };
}

export function barFills() {
  return Array.from(host.querySelectorAll('.oc-race-rows rect'), (bar) => bar.getAttribute('fill'));
}
