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

/** Fixed 320px width; the height is whatever the test says it is. */
function narrowContainer(size: { height: number }): HTMLDivElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'getBoundingClientRect', {
    value: () => ({
      width: 320,
      height: size.height,
      top: 0,
      left: 0,
      right: 320,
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
    const size = { height: 200 };
    const container = narrowContainer(size);
    const table = createTable(container, spec);
    fireResize(container, 320, 200);
    vi.advanceTimersByTime(200);

    openFirstDisclosure(container);
    fireResize(container, 330, 200);
    vi.advanceTimersByTime(200);

    const rows = container.querySelectorAll('tbody tr');
    expect(rows[0].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(true);
    expect(rows[1].querySelector<HTMLDetailsElement>('.oc-table-details details')?.open).toBe(
      false,
    );
    table.destroy();
  });
});
