import type { ResolvedChrome } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { createRenderContext } from '../render-context';
import { renderChromeLogo } from '../renderers/logo';

const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="10"></svg>')}`;
const chrome: ResolvedChrome = {
  topHeight: 0,
  bottomHeight: 20,
  logo: {
    href: src,
    x: 4,
    y: 6,
    width: 30,
    height: 10,
    position: 'bottom-right',
    alt: 'Publisher',
  },
};

describe('chrome logo', () => {
  it('paints one image with its source, bounds and accessible title', () => {
    const parent = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    renderChromeLogo(parent, chrome, 100, createRenderContext());
    expect(parent.innerHTML).toBe(
      `<image class="oc-chrome-logo" href="${src}" xlink:href="${src}" x="4" y="106" width="30" height="10" preserveAspectRatio="xMidYMid meet"><title>Publisher</title></image>`,
    );
  });
  it('rejects an unsafe source even in a hand-built layout', () => {
    const parent = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    renderChromeLogo(
      parent,
      { ...chrome, logo: { ...chrome.logo!, href: 'https://example.com/logo.svg' } },
      0,
      createRenderContext(),
    );
    expect(parent.innerHTML).toBe('');
  });
});

it('keeps a hostile SVG data URL inside the image attribute in DOM, HTML table, and static SVG', async () => {
  const { compileGraph, compileTable } = await import('@opendata-ai/openchart-engine');
  const { createGraphShell } = await import('../graph/shell');
  const { renderTable } = await import('../table-renderer');
  const { renderStaticSVG } = await import('../static');
  const hostile = 'data:image/svg+xml,"><img src=x onerror=alert(1)>';
  const logo = { src: hostile, width: 30, height: 10, position: 'top-right' as const };
  const parent = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  renderChromeLogo(
    parent,
    { ...chrome, logo: { ...chrome.logo!, href: hostile } },
    0,
    createRenderContext(),
  );
  const svgDoc = new DOMParser().parseFromString(
    new XMLSerializer().serializeToString(parent),
    'image/svg+xml',
  );
  const tableLayout = compileTable(
    {
      type: 'table',
      data: [{ name: 'A' }],
      columns: [{ key: 'name' }],
      chrome: { title: 'Title' },
      theme: { logo },
    },
    { width: 400, height: 300 },
  );
  const container = document.createElement('div');
  renderTable(tableLayout, container);
  const htmlDoc = new DOMParser().parseFromString(container.innerHTML, 'text/html');
  const staticSvg = renderStaticSVG(
    {
      mark: 'bar',
      data: [{ x: 'A', y: 1 }],
      encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
      theme: { logo },
      chrome: { title: 'Title' },
    },
    { width: 640, height: 400 },
  );
  const staticDoc = new DOMParser().parseFromString(staticSvg, 'image/svg+xml');
  const staticTable = renderStaticSVG(
    {
      type: 'table',
      data: [{ name: 'A' }],
      columns: [{ key: 'name' }],
      chrome: { title: 'Title' },
      theme: { logo },
    },
    { width: 640 },
  );
  const tableDoc = new DOMParser().parseFromString(staticTable, 'image/svg+xml');
  const graphSpec = {
    type: 'graph' as const,
    nodes: [{ id: 'a' }],
    edges: [],
    chrome: { title: 'Title' },
    theme: { logo },
  };
  const graphLayout = compileGraph(graphSpec, { width: 640, height: 400 });
  const graphHost = document.createElement('div');
  const shell = createGraphShell(
    graphHost,
    graphSpec,
    graphLayout,
    { autoResize: false },
    () => {},
  );
  shell.renderChrome(graphLayout);
  const graphDoc = new DOMParser().parseFromString(graphHost.innerHTML, 'text/html');
  shell.destroy();
  for (const [label, doc] of [
    ['svg', svgDoc],
    ['html', htmlDoc],
    ['static', staticDoc],
    ['static table', tableDoc],
    ['graph', graphDoc],
  ] as const) {
    expect(doc.querySelectorAll('img'), label).toHaveLength(0);
    expect(
      [...doc.querySelectorAll('image.oc-chrome-logo')].map((image) => [
        image.getAttribute('href'),
        image.getAttribute('xlink:href'),
      ]),
      label,
    ).toEqual([[hostile, hostile]]);
  }
});

it('positions graph headings, header canvas and legend around a top logo', async () => {
  const { compileGraph } = await import('@opendata-ai/openchart-engine');
  const { createGraphShell } = await import('../graph/shell');
  const spec = {
    type: 'graph' as const,
    nodes: [{ id: 'a' }],
    edges: [],
    chrome: { title: 'Title', subtitle: 'Subtitle' },
    theme: {
      chrome: {
        title: { textAlign: 'center' as const },
        subtitle: { textAlign: 'center' as const },
      },
      logo: { src, height: 30, position: 'top-right' as const },
    },
  };
  const layout = compileGraph(spec, { width: 400, height: 300 });
  const container = document.createElement('div');
  const shell = createGraphShell(container, spec, layout, { autoResize: false }, () => {});
  try {
    shell.renderChrome(layout);
    const header = container.querySelector('.oc-graph-chrome > svg')!;
    const height = layout.chrome.topHeight + layout.theme.spacing.padding;
    expect([header.getAttribute('viewBox'), header.getAttribute('height')]).toEqual([
      `0 0 ${layout.dimensions.width} ${height}`,
      String(height),
    ]);
    for (const [key, selector] of [
      ['title', '.oc-graph-chrome .oc-title'],
      ['subtitle', '.oc-graph-chrome .oc-subtitle'],
    ] as const) {
      const element = container.querySelector<HTMLElement>(selector)!;
      const resolved = layout.chrome[key]!;
      expect([
        element.style.left,
        element.style.top,
        element.style.width,
        element.style.transform,
        element.style.fontSize,
        element.style.lineHeight,
      ]).toEqual([
        `${resolved.x}px`,
        `${resolved.y}px`,
        `${resolved.maxWidth}px`,
        'translateX(-50%)',
        `${resolved.style.fontSize}px`,
        String(resolved.style.lineHeight),
      ]);
    }
    Object.defineProperty(shell.legendEl!, 'offsetWidth', { value: 120 });
    shell.syncChromeInset();
    expect(shell.chromeEl.style.right).toBe('');
    expect(shell.legendEl?.style.top).toBe(`${height}px`);
    const next = compileGraph({ ...spec, theme: undefined }, { width: 400, height: 300 });
    shell.renderChrome(next);
    shell.syncChromeInset();
    expect(shell.chromeEl.style.right).toBe('144px');
    expect(shell.legendEl?.style.top).toBe('');
  } finally {
    shell.destroy();
  }
});

it('places table headings and its logo canvas using the resolved header geometry', async () => {
  const { compileTable } = await import('@opendata-ai/openchart-engine');
  const { renderTable } = await import('../table-renderer');
  const layout = compileTable(
    {
      type: 'table',
      data: [{ name: 'A' }],
      columns: [{ key: 'name' }],
      chrome: { title: 'Title', subtitle: 'Subtitle' },
      theme: {
        chrome: { title: { textAlign: 'center' }, subtitle: { textAlign: 'center' } },
        logo: { src, height: 10, position: 'top-right' },
      },
    },
    { width: 400, height: 300 },
  );
  const host = document.createElement('div');
  renderTable(layout, host);
  for (const [key, selector] of [
    ['title', '.oc-table-title'],
    ['subtitle', '.oc-table-subtitle'],
  ] as const) {
    const item = layout.chrome[key]!;
    const element = host.querySelector<HTMLElement>(selector)!;
    expect([
      element.style.left,
      element.style.top,
      element.style.width,
      element.style.transform,
    ]).toEqual([`${item.x}px`, `${item.y}px`, `${item.maxWidth}px`, 'translateX(-50%)']);
  }
  const svg = host.querySelector('.oc-chrome > svg')!;
  const height = layout.chrome.topHeight + layout.theme.spacing.padding;
  expect([svg.getAttribute('viewBox'), svg.getAttribute('height')]).toEqual([
    `0 0 ${layout.width ?? 600} ${height}`,
    String(height),
  ]);
  const fallbackHost = document.createElement('div');
  renderTable({ ...layout, width: undefined }, fallbackHost);
  expect(fallbackHost.querySelector('.oc-chrome > svg')!.getAttribute('viewBox')).toBe(
    `0 0 600 ${height}`,
  );
});
