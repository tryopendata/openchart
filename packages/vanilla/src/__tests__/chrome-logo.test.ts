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
      `<image class="oc-chrome-logo" href="${src}" x="4" y="106" width="30" height="10" preserveAspectRatio="xMidYMid meet"><title>Publisher</title></image>`,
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
  const { compileTable } = await import('@opendata-ai/openchart-engine');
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
  for (const [label, doc] of [
    ['svg', svgDoc],
    ['html', htmlDoc],
    ['static', staticDoc],
  ] as const) {
    expect(doc.querySelectorAll('img'), label).toHaveLength(0);
    expect(
      [...doc.querySelectorAll('image.oc-chrome-logo')].map((image) => image.getAttribute('href')),
      label,
    ).toEqual([hostile]);
  }
});

it('paints a table header logo at the exact resolved box, including a separate row', async () => {
  const { compileTable } = await import('@opendata-ai/openchart-engine');
  const { renderTable } = await import('../table-renderer');
  const layout = compileTable(
    {
      type: 'table',
      data: [{ name: 'A' }],
      columns: [{ key: 'name' }],
      chrome: { title: 'Title' },
      theme: { logo: { src, width: 200, height: 60, position: 'top-right' } },
    },
    { width: 220, height: 300 },
  );
  const container = document.createElement('div');
  renderTable(layout, container);
  const image = container.querySelector('image.oc-chrome-logo')!;
  const logo = layout.chrome.logo!;
  expect([
    image.getAttribute('x'),
    image.getAttribute('y'),
    image.getAttribute('width'),
    image.getAttribute('height'),
  ]).toEqual([String(logo.x), String(logo.y), String(logo.width), String(logo.height)]);
  expect(layout.chrome.title!.y).toBeGreaterThanOrEqual(logo.y + logo.height);
});

it('paints a graph heading logo at its resolved box', async () => {
  const { compileGraph } = await import('@opendata-ai/openchart-engine');
  const { createGraphShell } = await import('../graph/shell');
  const spec = {
    type: 'graph' as const,
    nodes: [{ id: 'a' }],
    edges: [],
    chrome: { title: 'Title' },
    theme: { logo: { src, height: 30, position: 'top-right' as const } },
  };
  const layout = compileGraph(spec, { width: 400, height: 300 });
  const container = document.createElement('div');
  const shell = createGraphShell(container, spec, layout, { autoResize: false }, () => {});
  try {
    shell.renderChrome(layout);
    const image = container.querySelector('image.oc-chrome-logo')!;
    const logo = layout.chrome.logo!;
    expect([
      image.getAttribute('x'),
      image.getAttribute('y'),
      image.getAttribute('width'),
      image.getAttribute('height'),
    ]).toEqual([String(logo.x), String(logo.y), String(logo.width), String(logo.height)]);
  } finally {
    shell.destroy();
  }
});
