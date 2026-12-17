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
const longTitle = 'one two three four five six seven eight nine ten';
const logo = {
  src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="10"></svg>')}`,
  width: 30,
  height: 10,
  position: 'top-right' as const,
};
const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
const canvasDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');

/** Canvas that measures FaceB glyphs wide once `state.wide` is set. */
function stubCanvas(state: { wide: boolean }) {
  const ctx = {
    font: '',
    measureText(text: string) {
      return { width: text.length * (state.wide && this.font.includes('FaceB') ? 50 : 3) };
    },
  };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ctx,
  });
}

/** Rendered header size: wrapped title lines for SVG mounts, the fixed header height for tables. */
function headerGeometry(host: HTMLElement, kind: string): number {
  if (kind === 'table')
    return Number.parseFloat(host.querySelector<HTMLElement>('.oc-chrome')?.style.height ?? '0');
  return (
    host.querySelectorAll('.oc-title tspan').length || host.querySelectorAll('.oc-title').length
  );
}
afterEach(() => {
  if (canvasDescriptor)
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', canvasDescriptor);
  if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});
it.each([
  {
    name: 'chart',
    kind: 'svg',
    root: 'svg.oc-chart',
    mount: (host: HTMLElement) =>
      createChart(
        host,
        { ...barSpec, animation: false, chrome: { title: longTitle } },
        { autoResize: false },
      ),
  },
  {
    name: 'table',
    kind: 'table',
    root: '.oc-table-wrapper',
    mount: (host: HTMLElement) =>
      createTable(
        host,
        { ...table, chrome: { title: longTitle }, theme: { logo } },
        { autoResize: false },
      ),
  },
  {
    name: 'map',
    kind: 'svg',
    root: 'svg.oc-map',
    mount: (host: HTMLElement) =>
      createGeoMap(host, { ...map, chrome: { title: longTitle } }, { autoResize: false }),
  },
])('$name handles the latest font and ignores the superseded load', async ({
  mount,
  root,
  kind,
}) => {
  const state = { wide: false };
  stubCanvas(state);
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
    const before = headerGeometry(host, kind);
    expect(before).toBeGreaterThan(0);
    // FaceB now measures wide, so a reload that wrongly acts on FaceA's load would show here.
    state.wide = true;
    resolveA();
    await readyA;
    await Promise.resolve();
    expect(headerGeometry(host, kind)).toBe(before);
    resolveB();
    await readyB;
    await Promise.resolve();
    expect(headerGeometry(host, kind)).toBeGreaterThan(before);
    const rendered = host.querySelector(root);
    const family =
      root === 'svg.oc-chart'
        ? host.style.getPropertyValue('--_oc-font-family')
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
