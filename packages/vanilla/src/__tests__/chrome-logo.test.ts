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
