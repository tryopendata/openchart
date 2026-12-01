import type { ChartSpec, GeoMapSpec, SankeySpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { createRace } from '../race-mount';
import { createSankey } from '../sankey-mount';
import { createTable } from '../table-mount';

const descriptor = Object.getOwnPropertyDescriptor(document, 'fonts');
const canvasDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
afterEach(() => {
  if (descriptor) Object.defineProperty(document, 'fonts', descriptor);
  else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
  if (canvasDescriptor)
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', canvasDescriptor);
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});
function fonts(pending = 'PendingFace') {
  let resolve = () => {};
  const ready = new Promise<void>((done) => {
    resolve = done;
  });
  const check = vi.fn((font: string) => !font.includes(pending));
  Object.defineProperty(document, 'fonts', { configurable: true, value: { check, ready } });
  return {
    check,
    ready,
    resolve,
    async finish() {
      resolve();
      await ready;
      await Promise.resolve();
    },
  };
}
/** Canvas that measures PendingFace glyphs wide once `loaded` is set, like the real face landing. */
function wideOncePendingFaceLoads() {
  const state = { loaded: false };
  const ctx = {
    font: '',
    measureText(text: string) {
      return { width: text.length * (state.loaded && this.font.includes('PendingFace') ? 50 : 3) };
    },
  };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ctx,
  });
  return state;
}
const longTitle = 'one two three four five six seven eight nine ten';
const logo = {
  src: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="10"></svg>')}`,
  width: 30,
  height: 10,
  position: 'top-right' as const,
};
const titleLineCount = (host: HTMLElement) =>
  host.querySelectorAll('.oc-title tspan').length || host.querySelectorAll('.oc-title').length;
const theme = (family: string) => ({
  fonts: { family: 'BodyFace' },
  chrome: { title: { fontFamily: family } },
});
const chartSpec = {
  ...lineSpec,
  animation: false,
  chrome: { title: 'A title' },
  theme: theme('LoadedFace'),
} satisfies ChartSpec;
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
const mapSpec = {
  type: 'map',
  animation: false,
  geo: { features: topology, projection: 'identity' },
  data: [{ id: 'a', value: 2 }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
  chrome: { title: 'Title' },
  theme: theme('LoadedFace'),
} satisfies GeoMapSpec;
const sankeySpec = {
  type: 'sankey',
  animation: false,
  data: [{ from: 'A', to: 'B', amount: 10 }],
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'amount', type: 'quantitative' },
  },
  chrome: { title: 'Title' },
  theme: theme('LoadedFace'),
} satisfies SankeySpec;

it('uses loaded title metrics in the compiled chrome layout', async () => {
  const face = fonts();
  let loaded = false;
  const ctx = {
    font: '',
    measureText(text: string) {
      return { width: text.length * (loaded && this.font.includes('PendingFace') ? 50 : 3) };
    },
  };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ctx,
  });
  const host = createContainer();
  const chart = createChart(
    host,
    {
      ...chartSpec,
      chrome: { title: 'one two three four five six seven eight' },
      theme: theme('PendingFace'),
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = chart.layout.chrome.topHeight;
  const generation = Number(host.dataset.ocRenderGen);
  loaded = true;
  await face.finish();
  expect(chart.layout.chrome.topHeight).toBeGreaterThan(before);
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(Number(host.dataset.ocRenderGen)).toBe(generation + 1);
  chart.destroy();
});

it('does not reload an already loaded chrome face', async () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(host, chartSpec, { autoResize: false });
  expect(host.dataset.ocFontsState).toBe('ready');
  const before = host.dataset.ocRenderGen;
  await face.finish();
  expect(host.dataset.ocRenderGen).toBe(before);
  chart.destroy();
});

it('does not recheck unchanged families on render', () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(host, chartSpec, { autoResize: false });
  const checks = face.check.mock.calls.length;
  chart.resize();
  expect(face.check).toHaveBeenCalledTimes(checks);
  chart.destroy();
});

it('checks a loaded shared primary family once across different stack spellings', () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(
    host,
    {
      ...chartSpec,
      theme: {
        fonts: { family: '"Inter", sans-serif' },
        chrome: { title: { fontFamily: 'Inter, sans-serif' } },
      },
    },
    { autoResize: false },
  );
  const asked = face.check.mock.calls.map(([font]) => font);
  expect(new Set(asked).size).toBe(asked.length);
  expect(host.dataset.ocFontsState).toBe('ready');
  chart.destroy();
});

it('watches a spec-level chrome family override', async () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(
    host,
    { ...chartSpec, chrome: { title: { text: 'Title', style: { fontFamily: 'PendingFace' } } } },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = Number(host.dataset.ocRenderGen);
  await face.finish();
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  expect(host.dataset.ocFontsState).toBe('ready');
  chart.destroy();
});

it('ignores a theme font for chrome that is not drawn', () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(
    host,
    {
      ...chartSpec,
      theme: {
        ...theme('LoadedFace'),
        chrome: { title: { fontFamily: 'LoadedFace' }, subtitle: { fontFamily: 'PendingFace' } },
      },
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(face.check).not.toHaveBeenCalledWith('12px "PendingFace"');
  chart.destroy();
});

it.each(['chart', 'map'])('%s watches a changed theme font', async (kind) => {
  const face = fonts();
  const host = createContainer();
  const instance =
    kind === 'chart'
      ? createChart(host, chartSpec, { autoResize: false })
      : createGeoMap(host, mapSpec, { autoResize: false });
  expect(host.dataset.ocFontsState).toBe('ready');
  instance.setTheme({ theme: theme('PendingFace') });
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = Number(host.dataset.ocRenderGen);
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  instance.destroy();
});

it.each([
  {
    name: 'chart',
    mount(host: HTMLElement) {
      const instance = createChart(host, chartSpec, { autoResize: false });
      return {
        update: () => instance.update({ ...chartSpec, theme: theme('PendingFace') }),
        destroy: () => instance.destroy(),
      };
    },
  },
  {
    name: 'map',
    mount(host: HTMLElement) {
      const instance = createGeoMap(host, mapSpec, { autoResize: false });
      return {
        update: () => instance.update({ ...mapSpec, theme: theme('PendingFace') }),
        destroy: () => instance.destroy(),
      };
    },
  },
  {
    name: 'sankey',
    mount(host: HTMLElement) {
      const instance = createSankey(host, sankeySpec, { autoResize: false });
      return {
        update: () => instance.update({ ...sankeySpec, theme: theme('PendingFace') }),
        destroy: () => instance.destroy(),
      };
    },
  },
])('$name watches a changed spec font', async ({ mount }) => {
  const face = fonts();
  const host = createContainer();
  const instance = mount(host);
  instance.update();
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = Number(host.dataset.ocRenderGen);
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  instance.destroy();
});

it('ignores a superseded pending font', async () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(
    host,
    { ...chartSpec, theme: theme('PendingFace') },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  chart.setTheme({ theme: theme('LoadedFace') });
  const before = host.dataset.ocRenderGen;
  expect(host.dataset.ocFontsState).toBe('ready');
  await face.finish();
  expect(host.dataset.ocRenderGen).toBe(before);
  expect(host.dataset.ocFontsState).toBe('ready');
  chart.destroy();
});

it('watches a theme applied during an annotation drag', async () => {
  const face = fonts();
  const host = createContainer();
  const chart = createChart(
    host,
    { ...chartSpec, annotations: [{ type: 'text', x: '2021-01-01', y: 40, text: 'Peak' }] },
    { autoResize: false, interaction: 'edit', onEdit: vi.fn() },
  );
  const annotation = host.querySelector('.oc-annotation-text');
  if (!annotation) throw new Error('missing annotation');
  annotation.dispatchEvent(
    new MouseEvent('mousedown', { bubbles: true, clientX: 100, clientY: 100 }),
  );
  document.dispatchEvent(
    new MouseEvent('mousemove', { bubbles: true, clientX: 140, clientY: 130 }),
  );
  chart.setTheme({ theme: theme('PendingFace') });
  document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 140, clientY: 130 }));
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = Number(host.dataset.ocRenderGen);
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  chart.destroy();
});

it('reports table fonts ready and re-lays out the header once they load', async () => {
  const face = fonts();
  const state = wideOncePendingFaceLoads();
  const host = createContainer();
  const table = createTable(
    host,
    {
      type: 'table',
      animation: false,
      data: [{ x: 'A' }],
      columns: [{ key: 'x', label: 'X' }],
      chrome: { title: longTitle },
      theme: { ...theme('PendingFace'), logo },
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const headerHeight = () =>
    Number.parseFloat(host.querySelector<HTMLElement>('.oc-chrome')?.style.height ?? '0');
  const before = headerHeight();
  expect(before).toBeGreaterThan(0);
  state.loaded = true;
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(headerHeight()).toBeGreaterThan(before);
  table.destroy();
});

it('reports race font state and reloads its chrome font', async () => {
  const face = fonts();
  const state = wideOncePendingFaceLoads();
  const host = createContainer();
  const race = createRace(
    host,
    {
      type: 'race',
      mark: 'bar',
      data: [
        { key: 'A', year: 2020, value: 1 },
        { key: 'A', year: 2021, value: 2 },
      ],
      encoding: {
        time: { field: 'year', type: 'ordinal' },
        key: { field: 'key', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
      },
      race: { top: 1, duration: 2000, swap: 0, autoplay: false },
      chrome: { title: { text: longTitle, style: { fontFamily: 'PendingFace' } } },
      theme: theme('LoadedFace'),
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const linesBefore = titleLineCount(host);
  expect(linesBefore).toBeGreaterThan(0);
  state.loaded = true;
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(titleLineCount(host)).toBeGreaterThan(linesBefore);
  race.destroy();
});

/**
 * A FontFaceSet like the browser's for a chrome-only face: `ready` has already
 * resolved and `check` is false for descriptors matching `unloaded` until
 * `state.loaded` flips, which the default `load` does.
 */
function lazyFonts(
  unloaded: (font: string) => boolean,
  state: { loaded: boolean },
  settle: () => Promise<unknown[]> = async () => {
    await Promise.resolve();
    state.loaded = true;
    return [];
  },
) {
  const load = vi.fn(settle);
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: {
      check: (font: string) => state.loaded || !unloaded(font),
      load,
      ready: Promise.resolve(),
    },
  });
  return load;
}
const boldTitleChart = (host: HTMLElement) =>
  createChart(
    host,
    {
      ...chartSpec,
      chrome: { title: longTitle },
      theme: {
        fonts: { family: 'BodyFace' },
        chrome: { title: { fontFamily: 'PendingFace', fontWeight: 700 } },
      },
    },
    { autoResize: false },
  );

it('requests a chrome-only face at its drawn weight when ready has already resolved', async () => {
  const state = wideOncePendingFaceLoads();
  lazyFonts((font) => font.includes('PendingFace'), state);
  const host = createContainer();
  const chart = boldTitleChart(host);
  expect(host.dataset.ocFontsState).toBe('pending');
  const linesBefore = titleLineCount(host);
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
  expect(titleLineCount(host)).toBeGreaterThan(linesBefore);
  chart.destroy();
});

it('loads and re-lays out a bold chrome face when only the regular weight of the family is loaded', async () => {
  const state = wideOncePendingFaceLoads();
  // The 400 face is already usable; only the 700 descriptor is unloaded.
  lazyFonts((font) => font.includes('PendingFace') && font.startsWith('700 '), state);
  const host = createContainer();
  const chart = boldTitleChart(host);
  expect(host.dataset.ocFontsState).toBe('pending');
  const linesBefore = titleLineCount(host);
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
  expect(titleLineCount(host)).toBeGreaterThan(linesBefore);
  chart.destroy();
});

it('warns once with the descriptor and error when a font fails to load, then still re-lays out', async () => {
  const state = wideOncePendingFaceLoads();
  const failure = new Error('network down');
  lazyFonts(
    (font) => font.includes('PendingFace'),
    state,
    async () => {
      await Promise.resolve();
      state.loaded = true;
      throw failure;
    },
  );
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const host = createContainer();
  const chart = boldTitleChart(host);
  const linesBefore = titleLineCount(host);
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
  expect(titleLineCount(host)).toBeGreaterThan(linesBefore);
  expect(warn).toHaveBeenCalledTimes(1);
  const [message, reason] = warn.mock.calls[0] ?? [];
  expect(message).toContain('[openchart]');
  expect(message).toMatch(/700 \d+(\.\d+)?px "PendingFace"/);
  expect(reason).toBe(failure);
  chart.destroy();
});
