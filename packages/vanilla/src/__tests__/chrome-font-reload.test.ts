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
  expect(face.check).toHaveBeenCalledWith('12px "LoadedFace"');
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
  expect(face.check.mock.calls).toEqual([['12px "Inter"']]);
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
  const host = createContainer();
  const table = createTable(
    host,
    {
      type: 'table',
      animation: false,
      data: [{ x: 'A' }],
      columns: [{ key: 'x', label: 'X' }],
      chrome: { title: 'Title' },
      theme: theme('PendingFace'),
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const wrapper = host.querySelector('.oc-table-wrapper');
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(host.querySelector('.oc-table-wrapper')).not.toBe(wrapper);
  table.destroy();
});

it('reports race font state and reloads its chrome font', async () => {
  const face = fonts();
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
      chrome: { title: { text: 'Title', style: { fontFamily: 'PendingFace' } } },
      theme: theme('LoadedFace'),
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const root = host.firstElementChild;
  await face.finish();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(host.firstElementChild).not.toBe(root);
  race.destroy();
});

it('requests a chrome-only face at its drawn weight when ready has already resolved', async () => {
  // Models the browser: nothing has asked for the face yet, so `ready` is
  // resolved and `check` is false until `load` is called.
  let loaded = false;
  const check = vi.fn((font: string) => loaded || !font.includes('PendingFace'));
  const load = vi.fn(async () => {
    await Promise.resolve();
    loaded = true;
    return [];
  });
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { check, load, ready: Promise.resolve() },
  });
  const host = createContainer();
  const chart = createChart(
    host,
    {
      ...chartSpec,
      theme: {
        fonts: { family: 'BodyFace' },
        chrome: { title: { fontFamily: 'PendingFace', fontWeight: 700 } },
      },
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  expect(load).toHaveBeenCalledTimes(1);
  expect(load.mock.calls[0]?.[0]).toMatch(/^700 \d+(\.\d+)?px "PendingFace"$/);
  const before = Number(host.dataset.ocRenderGen);
  await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  chart.destroy();
});
