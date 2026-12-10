import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGraph } from '../graph-mount';
import { createTable } from '../table-mount';

/**
 * Table and graph headers with a top logo are fixed-height boxes sized from the
 * compiled chrome, so the line count must come from the drawn font's measured
 * widths and be redone once a late webfont lands.
 */

const fontsDescriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
const canvasDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
afterEach(() => {
  if (fontsDescriptor) Object.defineProperty(document, 'fonts', fontsDescriptor);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
  if (canvasDescriptor)
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', canvasDescriptor);
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const logo = {
  src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="10"></svg>')}`,
  width: 30,
  height: 10,
  position: 'top-right' as const,
};
const title = 'one two three four five six seven eight nine ten';
const theme = { logo, chrome: { title: { fontFamily: 'WideFace' } } };

/** Canvas whose glyph width depends on a flag, standing in for a wide chrome face. */
function stubCanvas(state: { wide: boolean }) {
  const measured = {
    font: '',
    measureText: (text: string) => ({ width: text.length * (state.wide ? 40 : 3) }),
  };
  // Every other canvas call (the graph renderer draws on this context) is a no-op.
  const ctx = new Proxy(measured as Record<string | symbol, unknown>, {
    get: (target, key) => (key in target ? target[key] : () => undefined),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ctx,
  });
}

/** A FontFaceSet whose face is unrequested (ready already resolved) until `load` runs. */
function lateFonts(onLoad: () => void) {
  let loaded = false;
  const load = vi.fn(async () => {
    await Promise.resolve();
    loaded = true;
    onLoad();
    return [];
  });
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: {
      check: (font: string) => loaded || !font.includes('WideFace'),
      load,
      ready: Promise.resolve(),
    },
  });
  return load;
}

const tableSpec = {
  type: 'table' as const,
  animation: false as const,
  data: [{ x: 'A' }],
  columns: [{ key: 'x', label: 'X' }],
  chrome: { title },
  theme,
};
const graphSpec = {
  type: 'graph' as const,
  animation: false as const,
  nodes: [{ id: 'a' }, { id: 'b' }],
  edges: [{ source: 'a', target: 'b' }],
  chrome: { title },
  theme,
};

const tableHeaderHeight = (host: HTMLElement) =>
  Number.parseFloat(host.querySelector<HTMLElement>('.oc-chrome')?.style.height ?? '0');
const graphHeaderHeight = (host: HTMLElement) =>
  Number.parseFloat(host.querySelector<HTMLElement>('.oc-graph-chrome')?.style.height ?? '0');

it('sizes a table header from measured widths of its chrome font', () => {
  const state = { wide: false };
  stubCanvas(state);
  const narrowHost = createContainer();
  const narrow = createTable(narrowHost, tableSpec, { autoResize: false });
  const narrowHeight = tableHeaderHeight(narrowHost);
  narrow.destroy();

  state.wide = true;
  const wideHost = createContainer();
  const wide = createTable(wideHost, tableSpec, { autoResize: false });
  expect(tableHeaderHeight(wideHost)).toBeGreaterThan(narrowHeight);
  wide.destroy();
});

it('re-lays out a table header once a late chrome webfont loads', async () => {
  const state = { wide: false };
  stubCanvas(state);
  lateFonts(() => {
    state.wide = true;
  });
  const host = createContainer();
  const table = createTable(host, tableSpec, { autoResize: false });
  const before = tableHeaderHeight(host);
  expect(host.dataset.ocFontsState).toBe('pending');
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
  expect(tableHeaderHeight(host)).toBeGreaterThan(before);
  table.destroy();
});

it('sizes a graph header from measured widths and re-lays it out when the chrome webfont loads', async () => {
  const state = { wide: false };
  stubCanvas(state);
  lateFonts(() => {
    state.wide = true;
  });
  const host = createContainer();
  const graph = createGraph(host, graphSpec, { autoResize: false });
  const before = graphHeaderHeight(host);
  expect(before).toBeGreaterThan(0);
  expect(host.dataset.ocFontsState).toBe('pending');
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
  expect(graphHeaderHeight(host)).toBeGreaterThan(before);
  graph.destroy();
});

it('wraps graph footer text with the measurements used to size it', () => {
  stubCanvas({ wide: false });
  const host = createContainer(390);
  const brand = { text: 'Local research\nOpen methods', style: { fontSize: 28 } };
  const spec = { ...graphSpec, chrome: { brand } };
  const graph = createGraph(host, spec, { autoResize: false });
  const lines = () =>
    [...host.querySelectorAll('.oc-attribution-footer .oc-brand tspan')].map(
      (line) => line.textContent,
    );

  try {
    expect(lines(), 'mount').toEqual(['Local research', 'Open methods']);

    graph.update({ ...spec, chrome: { brand: { ...brand, text: 'County studies\nOpen data' } } });
    expect(lines(), 'update').toEqual(['County studies', 'Open data']);

    host.style.width = '320px';
    graph.resize();
    expect(host.querySelector('.oc-attribution-footer')?.getAttribute('viewBox')).toMatch(
      /^0 0 320 /,
    );
    expect(lines(), 'resize').toEqual(['County studies', 'Open data']);
  } finally {
    graph.destroy();
  }
});
