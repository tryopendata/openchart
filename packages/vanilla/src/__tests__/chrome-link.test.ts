import type { ChartSpec, GeoMapSpec, TableSpec } from '@opendata-ai/openchart-core';
import { computeChrome, resolveTheme } from '@opendata-ai/openchart-core';
import { compileChart, compileTable } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';
import { renderChromeElement } from '../renderers/chrome';
import { renderStaticSVG } from '../static';
import { createTable } from '../table-mount';
import { renderTable } from '../table-renderer';

const href = 'https://ec.europa.eu/eurostat';
const chart: ChartSpec = {
  mark: 'point',
  animation: false,
  data: [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  chrome: {
    title: { text: 'A title with enough words to wrap across lines', href },
    source: { text: 'Eurostat', href },
  },
};
const table: TableSpec = {
  type: 'table',
  animation: false,
  data: [{ name: 'A' }],
  columns: [{ key: 'name' }],
  chrome: chart.chrome,
};
const map: GeoMapSpec = {
  type: 'map',
  animation: false,
  data: [{ id: 'a', value: 1 }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
  chrome: chart.chrome,
  geo: {
    projection: 'mercator',
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, -10],
        ],
      ],
    },
  },
};
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function expectLink(link: Element | null): void {
  expect(link?.tagName.toLowerCase()).toBe('a');
  expect(link?.getAttribute('href')).toBe(href);
  expect(link?.getAttribute('target')).toBe('_blank');
  expect(link?.getAttribute('rel')).toBe('noopener noreferrer');
  expect(link?.classList.contains('oc-chrome-link')).toBe(true);
}

describe('linked chrome text', () => {
  it('links every chrome text slot', () => {
    const keys = ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer', 'brand'];
    const svg = renderStaticSVG(
      {
        ...chart,
        chrome: Object.fromEntries(keys.map((key) => [key, { text: key, href }])),
      },
      { width: 680, height: 500 },
    );
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    for (const key of keys)
      expectLink(doc.querySelector(`[data-chrome-key="${key}"]`)?.parentElement ?? null);
  });

  it.each(
    [330, 360, 680].flatMap((width) => [12, 14].map((axisTick) => ({ width, axisTick }))),
  )('wraps linked text without changing geometry at $width px and $axisTick px ticks', ({
    width,
    axisTick,
  }) => {
    const host = createContainer(width, 500);
    const instance = createChart(host, chart);
    cleanups.push(() => {
      instance.destroy();
      host.remove();
    });
    for (const key of ['source', 'title'] as const) {
      const text = host.querySelector(`[data-chrome-key="${key}"]`)!;
      expectLink(text.parentElement);
      expect(text.parentElement?.getAttribute('xlink:href')).toBe(href);
      const plain = renderStaticSVG(
        {
          ...chart,
          chrome: {
            ...chart.chrome,
            [key]: {
              text:
                key === 'source' ? 'Eurostat' : 'A title with enough words to wrap across lines',
            },
          },
        },
        { width, height: 500, theme: { fonts: { sizes: { axisTick } } } },
      );
      const linked = renderStaticSVG(chart, {
        width,
        height: 500,
        theme: { fonts: { sizes: { axisTick } } },
      });
      const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml');
      expect(parse(linked).querySelector(`[data-chrome-key="${key}"]`)?.outerHTML).toBe(
        parse(plain).querySelector(`[data-chrome-key="${key}"]`)?.outerHTML,
      );
    }
  });

  it.each([
    ['chart', chart],
    ['table', table],
    ['map', map],
  ] as const)('serializes linked chrome and the xlink namespace for static %s output', (_kind, spec) => {
    const svg = renderStaticSVG(spec, { width: 680, height: 500, watermark: false });
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expectLink(doc.querySelector('[data-chrome-key="source"]')?.parentElement ?? null);
    expect(svg).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
    expect(
      doc
        .querySelector('[data-chrome-key="source"]')
        ?.parentElement?.getAttributeNS('http://www.w3.org/1999/xlink', 'href'),
    ).toBe(href);
  });

  it('renders an HTML table title link and a measured SVG source link', () => {
    const host = createContainer();
    const instance = createTable(host, table);
    cleanups.push(() => {
      instance.destroy();
      host.remove();
    });
    expectLink(host.querySelector('a.oc-table-title'));
    expectLink(host.querySelector('[data-chrome-key="source"]')?.parentElement ?? null);
  });

  it('renders a geo map source link', () => {
    const host = createContainer();
    const instance = createGeoMap(host, map);
    cleanups.push(() => {
      instance.destroy();
      host.remove();
    });
    expectLink(host.querySelector('[data-chrome-key="source"]')?.parentElement ?? null);
  });

  it.each([
    'select',
    'edit',
  ] as const)('selects linked source without navigating in %s mode', (interaction) => {
    const host = createContainer();
    const onSelect = vi.fn();
    const instance = createChart(host, chart, { interaction, onSelect });
    cleanups.push(() => {
      instance.destroy();
      host.remove();
    });
    const text = host.querySelector('[data-chrome-key="source"]')!;
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    text.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(onSelect).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'chrome', key: 'source' }),
    );
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,x',
    'ftp://x',
    '/relative',
  ])('drops unsafe resolved href %s even without validation', (unsafe) => {
    expect(
      computeChrome({ source: { text: 'Eurostat', href: unsafe } }, resolveTheme(), 680).source
        ?.href,
    ).toBeUndefined();
    const layout = compileChart(chart, { width: 680, height: 500 });
    const parent = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    renderChromeElement(parent, { ...layout.chrome.source!, href: unsafe }, 'oc-source', 'source');
    expect(parent.querySelector('a')).toBeNull();
    expect(parent.querySelector('text')?.textContent).toBe('Eurostat');
    const compiled = compileTable(table, { width: 680, height: 500 });
    const html = renderTable(
      {
        ...compiled,
        chrome: {
          ...compiled.chrome,
          title: { ...compiled.chrome.title!, href: unsafe },
          source: { ...compiled.chrome.source!, href: unsafe },
        },
      },
      document.createElement('div'),
    );
    expect(html.querySelector('.oc-table-title')?.tagName).toBe('DIV');
    expect(
      html.querySelector('[data-chrome-key="source"]')?.parentElement?.tagName.toLowerCase(),
    ).toBe('svg');
  });
});
