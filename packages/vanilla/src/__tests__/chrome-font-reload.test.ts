import { afterEach, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { themeFontFamilies } from '../measure-text';
import { createChart } from '../mount';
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

function fonts(loaded: boolean) {
  let resolve = () => {};
  const ready = new Promise<void>((done) => {
    resolve = done;
  });
  const check = vi.fn((font: string) => loaded || !font.includes('ChromeFace'));
  Object.defineProperty(document, 'fonts', { configurable: true, value: { check, ready } });
  return { check, ready, resolve };
}
const theme = { fonts: { family: 'BodyFace' }, chrome: { title: { fontFamily: 'ChromeFace' } } };
const chartSpec = { ...lineSpec, animation: false as const, chrome: { title: 'A title' }, theme };

it('remeasures chart title after its chrome font loads', async () => {
  const face = fonts(false);
  let loaded = false;
  const measured: string[] = [];
  const ctx = {
    font: '',
    measureText(text: string) {
      measured.push(this.font);
      return { width: text.length * (loaded ? 12 : 4) };
    },
  };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ctx,
  });
  const host = createContainer();
  const chart = createChart(host, chartSpec, { autoResize: false });
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = Number(host.dataset.ocRenderGen);
  const measurementsBefore = measured.filter((font) => font.includes('ChromeFace')).length;
  expect(measurementsBefore).toBeGreaterThan(0);
  loaded = true;
  face.resolve();
  await face.ready;
  await Promise.resolve();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  expect(measured.filter((font) => font.includes('ChromeFace')).length).toBeGreaterThan(
    measurementsBefore,
  );
  chart.destroy();
});

it('does not redraw when the chrome font is loaded', async () => {
  const face = fonts(true);
  const host = createContainer();
  const chart = createChart(host, chartSpec, { autoResize: false });
  expect(face.check).toHaveBeenCalledWith('12px "ChromeFace"');
  expect(host.dataset.ocFontsState).toBe('ready');
  const before = host.dataset.ocRenderGen;
  face.resolve();
  await face.ready;
  expect(host.dataset.ocRenderGen).toBe(before);
  chart.destroy();
});

it('checks a shared body and chrome family once and redraws once', async () => {
  const face = fonts(false);
  const host = createContainer();
  const chart = createChart(
    host,
    { ...chartSpec, theme: { ...theme, fonts: { family: 'ChromeFace' } } },
    { autoResize: false },
  );
  expect(themeFontFamilies('ChromeFace', chart.layout.theme)).toEqual(['ChromeFace']);
  expect(face.check.mock.calls).toEqual([['12px "ChromeFace"']]);
  const before = Number(host.dataset.ocRenderGen);
  face.resolve();
  await face.ready;
  await Promise.resolve();
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  chart.destroy();
});

it('watches a table chrome family', async () => {
  const face = fonts(false);
  const host = createContainer();
  const table = createTable(
    host,
    {
      type: 'table',
      animation: false,
      data: [{ x: 'A' }],
      columns: [{ key: 'x', label: 'X' }],
      chrome: { title: 'Title' },
      theme,
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = host.querySelector('.oc-table-wrapper');
  face.resolve();
  await face.ready;
  await Promise.resolve();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(host.querySelector('.oc-table-wrapper')).not.toBe(before);
  table.destroy();
});

it('watches a sankey chrome family', async () => {
  const face = fonts(false);
  const host = createContainer();
  const sankey = createSankey(
    host,
    {
      type: 'sankey',
      animation: false,
      data: [{ from: 'A', to: 'B', amount: 10 }],
      encoding: {
        source: { field: 'from', type: 'nominal' },
        target: { field: 'to', type: 'nominal' },
        value: { field: 'amount', type: 'quantitative' },
      },
      chrome: { title: 'Title' },
      theme,
    },
    { autoResize: false },
  );
  expect(host.dataset.ocFontsState).toBe('pending');
  const before = Number(host.dataset.ocRenderGen);
  face.resolve();
  await face.ready;
  await Promise.resolve();
  expect(host.dataset.ocFontsState).toBe('ready');
  expect(Number(host.dataset.ocRenderGen)).toBe(before + 1);
  sankey.destroy();
});
