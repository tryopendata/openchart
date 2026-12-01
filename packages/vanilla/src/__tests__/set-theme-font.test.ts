import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec } from '../__test-fixtures__/specs';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createTable } from '../table-mount';

const topology = {
  type: 'Topology',
  objects: {
    regions: {
      type: 'GeometryCollection',
      geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
    },
  },
  arcs: [
    [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ],
  ],
};
const map = {
  type: 'map' as const,
  animation: false as const,
  geo: { features: topology, projection: 'identity' as const },
  data: [{ id: 'a', value: 2 }],
  encoding: {
    key: { field: 'id', type: 'nominal' as const },
    color: { field: 'value', type: 'quantitative' as const },
  },
};
const table = {
  type: 'table' as const,
  animation: false as const,
  data: [{ x: 'A' }],
  columns: [{ key: 'x', label: 'X' }],
};
const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
afterEach(() => {
  if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});
it.each([
  {
    name: 'chart',
    root: 'svg.oc-chart',
    mount: (host: HTMLElement) =>
      createChart(host, { ...barSpec, animation: false }, { autoResize: false }),
  },
  {
    name: 'table',
    root: '.oc-table-wrapper',
    mount: (host: HTMLElement) => createTable(host, table, { autoResize: false }),
  },
  {
    name: 'map',
    root: 'svg.oc-map',
    mount: (host: HTMLElement) => createGeoMap(host, map, { autoResize: false }),
  },
])('$name redraws for the latest font and ignores the superseded load', async ({ mount, root }) => {
  let resolveA = () => {};
  let resolveB = () => {};
  const readyA = new Promise<void>((resolve) => {
    resolveA = resolve;
  });
  const readyB = new Promise<void>((resolve) => {
    resolveB = resolve;
  });
  let checked = '';
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: {
      check: (font: string) => {
        checked = font;
        return !font.includes('FaceA') && !font.includes('FaceB');
      },
      get ready() {
        return checked.includes('FaceA') ? readyA : readyB;
      },
    },
  });
  const host = createContainer();
  const instance = mount(host);
  try {
    instance.setTheme({ theme: { fonts: { family: 'FaceA' } } });
    instance.setTheme({ theme: { fonts: { family: 'FaceB' } } });
    const before = host.dataset.ocRenderGen;
    const rootBefore = host.querySelector(root);
    resolveA();
    await readyA;
    await Promise.resolve();
    expect(host.dataset.ocRenderGen).toBe(before);
    expect(host.querySelector(root)).toBe(rootBefore);
    resolveB();
    await readyB;
    await Promise.resolve();
    if (root === '.oc-table-wrapper') expect(host.querySelector(root)).not.toBe(rootBefore);
    else expect(Number(host.dataset.ocRenderGen)).toBe(Number(before) + 1);
    const rendered = host.querySelector(root);
    const family =
      root === 'svg.oc-chart'
        ? host.style.getPropertyValue('--oc-font-family')
        : (rendered?.getAttribute('font-family') ?? rendered?.getAttribute('style'));
    expect(family).toContain('FaceB');
  } finally {
    instance.destroy();
  }
});

it('keeps table search focus and pending input when the theme font finishes loading', async () => {
  let resolveReady = () => {};
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { check: (font: string) => !font.includes('LateFace'), ready },
  });
  const host = createContainer();
  const instance = createTable(host, { ...table, search: true }, { autoResize: false });
  try {
    instance.setTheme({ theme: { fonts: { family: 'LateFace' } } });
    const input = host.querySelector<HTMLInputElement>('.oc-table-search input');
    if (!input) throw new Error('search input missing');
    input.focus();
    input.value = 'Al';
    input.setSelectionRange(1, 1);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    resolveReady();
    await ready;
    await Promise.resolve();
    const after = host.querySelector<HTMLInputElement>('.oc-table-search input');
    expect(document.activeElement).toBe(after);
    expect([after?.value, after?.selectionStart, after?.selectionEnd]).toEqual(['Al', 1, 1]);
  } finally {
    instance.destroy();
  }
});
