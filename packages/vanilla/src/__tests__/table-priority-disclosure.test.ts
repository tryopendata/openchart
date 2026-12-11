/**
 * Row "More" disclosures on a priority table survive re-renders (#158).
 *
 * happy-dom's ResizeObserver never fires, so a controllable mock drives it.
 */

import type { TableSpec } from '@opendata-ai/openchart-engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTable } from '../table-mount';

type ObserverCallback = (entries: ResizeObserverEntry[]) => void;
const observers: { element: Element | null; callback: ObserverCallback }[] = [];

class MockResizeObserver {
  private readonly record: { element: Element | null; callback: ObserverCallback };
  constructor(callback: ObserverCallback) {
    this.record = { element: null, callback };
    observers.push(this.record);
  }
  observe(element: Element): void {
    this.record.element = element;
  }
  disconnect(): void {
    this.record.element = null;
  }
  unobserve(): void {}
}

function fireResize(element: Element, width: number, height: number): void {
  for (const o of observers) {
    if (o.element !== element) continue;
    o.callback([
      {
        contentRect: { width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0 },
        target: element,
      } as unknown as ResizeObserverEntry,
    ]);
  }
}

/** Width defaults to 320px (priority layout); the test moves either through `size`. */
function narrowContainer(size: { height: number; width?: number }): HTMLDivElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'getBoundingClientRect', {
    value: () => ({
      get width() {
        return size.width ?? 320;
      },
      height: size.height,
      top: 0,
      left: 0,
      right: size.width ?? 320,
      bottom: size.height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  });
  document.body.appendChild(container);
  return container;
}

const spec: TableSpec = {
  type: 'table',
  animation: false,
  mobileLayout: 'priority',
  data: [
    { name: 'Alice', age: 30, city: 'Portland' },
    { name: 'Bob', age: 25, city: 'Seattle' },
  ],
  columns: [
    { key: 'name', label: 'Name', priority: 1 },
    { key: 'age', label: 'Age', priority: 1 },
    { key: 'city', label: 'City', priority: 2 },
  ],
};

describe('priority table row disclosures', () => {
  let originalRO: typeof globalThis.ResizeObserver;

  beforeEach(() => {
    observers.length = 0;
    originalRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.ResizeObserver = originalRO;
    document.body.innerHTML = '';
  });

  function openFirstDisclosure(container: HTMLElement): HTMLDetailsElement {
    const details = container.querySelector<HTMLDetailsElement>('tbody .oc-table-details details');
    if (!details) throw new Error('no row disclosure rendered');
    details.open = true;
    return details;
  }

  it('stays open when opening it grows an auto-height container', () => {
    const size = { height: 200 };
    const container = narrowContainer(size);
    const table = createTable(container, spec);
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);

    const details = openFirstDisclosure(container);
    size.height = 260;
    fireResize(container, 320, 260);
    vi.advanceTimersByTime(200);

    expect(details.isConnected).toBe(true);
    expect(details.open).toBe(true);
    table.destroy();
  });

  it('reopens on the rebuilt row after a width change re-renders the table', () => {
    const size = { height: 200, width: 320 };
    const container = narrowContainer(size);
    const table = createTable(container, spec);
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);

    openFirstDisclosure(container);
    size.width = 330;
    fireResize(container, 330, 200);
    vi.advanceTimersByTime(200);

    const rows = container.querySelectorAll('tbody tr');
    expect(rows[0].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(true);
    expect(rows[1].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(
      false,
    );
    table.destroy();
  });

  it('reopens after the container widens out of priority mode and narrows again', () => {
    const size = { height: 200, width: 320 };
    const container = narrowContainer(size);
    const table = createTable(container, spec);
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);
    openFirstDisclosure(container);

    size.width = 1000;
    fireResize(container, 1000, 200);
    vi.advanceTimersByTime(200);
    expect(container.querySelector('.oc-table-details')).toBeNull();

    size.width = 320;
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);

    const rows = container.querySelectorAll('tbody tr');
    expect(rows[0].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(true);
    expect(rows[1].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(
      false,
    );
    table.destroy();
  });

  it('stays closed after the reader closes it, across a round trip', () => {
    const size = { height: 200, width: 320 };
    const container = narrowContainer(size);
    const table = createTable(container, spec);
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);
    const details = openFirstDisclosure(container);
    size.width = 330;
    fireResize(container, 330, 200);
    vi.advanceTimersByTime(200);
    const reopened = container.querySelector<HTMLDetailsElement>('tbody .oc-table-details details');
    expect(reopened?.open).toBe(true);
    expect(details.isConnected).toBe(false);
    if (reopened) reopened.open = false;

    size.width = 1000;
    fireResize(container, 1000, 200);
    vi.advanceTimersByTime(200);
    size.width = 320;
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);

    const rows = container.querySelectorAll('tbody tr');
    expect(rows[0].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(
      false,
    );
    table.destroy();
  });

  it('keeps focus on the row summary through a width-change re-render', () => {
    const size = { height: 200, width: 320 };
    const container = narrowContainer(size);
    const table = createTable(container, spec);
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);
    const rowSummary = (id: number) =>
      container.querySelectorAll<HTMLElement>('tbody .oc-table-details summary')[id];
    rowSummary(1).focus();
    expect(document.activeElement).toBe(rowSummary(1));

    size.width = 330;
    fireResize(container, 330, 200);
    vi.advanceTimersByTime(200);

    expect(document.activeElement).toBe(rowSummary(1));
    table.destroy();
  });
});

describe('priority table summary focus through a late font load', () => {
  const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
  const canvasDescriptor = Object.getOwnPropertyDescriptor(
    HTMLCanvasElement.prototype,
    'getContext',
  );
  let originalRO: typeof globalThis.ResizeObserver;

  beforeEach(() => {
    originalRO = globalThis.ResizeObserver;
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalRO;
    if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
    else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    if (canvasDescriptor)
      Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', canvasDescriptor);
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const title = 'one two three four five six seven eight nine ten';

  /** Glyph width follows the family the canvas font was last set to. */
  function stubCanvas(widthFor: (font: string) => number): void {
    const ctx = {
      font: '',
      measureText(text: string) {
        return { width: text.length * widthFor(this.font) };
      },
    };
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      value: () => ctx,
    });
  }

  const headerHeight = (host: HTMLElement) =>
    Number.parseFloat(host.querySelector<HTMLElement>('.oc-chrome')?.style.height ?? '0');

  it('returns focus to the same row summary when the font-ready re-render replaces it', async () => {
    let loaded = false;
    stubCanvas(() => 3);
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: {
        check: (font: string) => loaded || !font.includes('WideFace'),
        load: vi.fn(async () => {
          await Promise.resolve();
          loaded = true;
          return [];
        }),
        ready: Promise.resolve(),
      },
    });
    const container = narrowContainer({ height: 200 });
    const table = createTable(
      container,
      { ...spec, chrome: { title }, theme: { chrome: { title: { fontFamily: 'WideFace' } } } },
      { autoResize: false },
    );
    const summaries = () =>
      container.querySelectorAll<HTMLElement>('tbody .oc-table-details summary');
    summaries()[1].focus();
    const before = summaries()[1];
    expect(document.activeElement).toBe(before);

    await vi.waitFor(() => expect(container.dataset.ocFontsState).toBe('ready'));

    expect(before.isConnected).toBe(false);
    expect(document.activeElement).toBe(summaries()[1]);
    table.destroy();
  });

  it('measures chrome with the family of an updated spec', () => {
    stubCanvas((font) => (font.includes('WideFace') ? 40 : 3));
    const container = narrowContainer({ height: 200 });
    const logo = {
      src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="10"></svg>')}`,
      width: 30,
      height: 10,
      position: 'top-right' as const,
    };
    const base = { ...spec, chrome: { title }, theme: { logo } };
    const table = createTable(container, base, { autoResize: false });
    const narrow = headerHeight(container);

    table.update({ ...base, theme: { logo, fonts: { family: 'WideFace' } } });

    expect(headerHeight(container)).toBeGreaterThan(narrow);
    table.destroy();
  });
});
