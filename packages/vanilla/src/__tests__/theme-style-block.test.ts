import { type ResolvedTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildThemeStyleBlock,
  copyComputedThemeProperties,
  injectThemeStyleBlock,
  prepareSettledExportTheme,
} from '../theme-style-block';

const SVG_NS = 'http://www.w3.org/2000/svg';

describe('buildThemeStyleBlock', () => {
  it('resolves every class-based chrome fill so exports survive detachment', () => {
    const css = buildThemeStyleBlock(resolveTheme());

    // These chrome elements take their fill from CSS classes, not inline attrs,
    // so they vanish in a serialized/rasterized export unless this block carries
    // them. Guard each one — a renderer that stops inlining a fill (as metrics
    // did) must be covered here.
    expect(css).toContain('.oc-metric-label');
    expect(css).toContain('.oc-metric-value');
    expect(css).toContain('.oc-metric-delta-up');
    expect(css).toContain('.oc-metric-delta-down');
    expect(css).toContain('.oc-eyebrow-dot');
    expect(css).toContain('.oc-legend text');
    expect(css).toContain('.oc-endpoint-label');

    // The custom properties the rules reference must be defined on svg.oc-chart,
    // else the var() lookups resolve to nothing once detached from the page.
    expect(css).toMatch(/svg\.oc-chart[^{}]*\{[^}]*--oc-text:/);
    expect(css).toMatch(/--oc-positive:/);
    expect(css).toMatch(/--oc-negative:/);
  });

  it('resolves --oc-text to a concrete color (no unresolved var references)', () => {
    const css = buildThemeStyleBlock(resolveTheme());
    // The default theme's text color is a hex, not a var() — the block must
    // carry a real value, not defer to a page variable that won't exist.
    expect(css).toMatch(/--oc-text:\s*#[0-9a-fA-F]/);
  });
});

describe('injectThemeStyleBlock', () => {
  function makeSvg(): SVGElement {
    return document.createElementNS(SVG_NS, 'svg');
  }

  it('adds a <style data-oc-theme> into <defs>', () => {
    const svg = makeSvg();
    injectThemeStyleBlock(svg, resolveTheme());

    const style = svg.querySelector('defs > style[data-oc-theme]');
    expect(style).not.toBeNull();
    expect(style?.textContent).toContain('.oc-metric-value');
  });

  it('creates <defs> when the SVG has none', () => {
    const svg = makeSvg();
    expect(svg.querySelector('defs')).toBeNull();
    injectThemeStyleBlock(svg, resolveTheme());
    expect(svg.querySelector('defs')).not.toBeNull();
  });

  it('replaces its existing block when preparation repeats with a new theme', () => {
    const svg = makeSvg();
    injectThemeStyleBlock(svg, resolveTheme());
    injectThemeStyleBlock(svg, resolveTheme({ colors: { text: '#abcdef' } }));
    expect(svg.querySelectorAll('style[data-oc-theme]')).toHaveLength(1);
    expect(svg.querySelector('style')?.textContent).toContain('--oc-text: #abcdef');
  });

  it('is a no-op when theme is undefined', () => {
    const svg = makeSvg();
    injectThemeStyleBlock(svg, undefined);
    expect(svg.querySelector('style[data-oc-theme]')).toBeNull();
  });
});

it('keeps host CSS token overrides when the SVG is exported', () => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.style.setProperty('--oc-positive', '#123456');
  svg.style.setProperty('--oc-border-radius', '18px');
  document.body.appendChild(svg);
  const clone = svg.cloneNode(true) as SVGElement;
  copyComputedThemeProperties(svg, clone);
  injectThemeStyleBlock(clone, resolveTheme());
  expect(clone.style.getPropertyValue('--oc-positive')).toBe('#123456');
  expect(clone.style.getPropertyValue('--oc-border-radius')).toBe('18px');
  svg.remove();
});

describe('unsafe theme leaves', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Declarations on the root rule, parsed the way a detached viewer reads them. */
  function rootDeclarations(css: string): Record<string, string> {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    const root = sheet.cssRules[0] as CSSStyleRule;
    return Object.fromEntries(
      Array.from(root.style, (name) => [name, root.style.getPropertyValue(name).trim()]),
    );
  }

  function withLeaves(patch: (theme: ResolvedTheme) => void): ResolvedTheme {
    const theme = structuredClone(resolveTheme({ colors: { negative: '#aa2233' } }));
    patch(theme);
    return theme;
  }

  it.each([
    [
      'a closing style tag in a color',
      (t: ResolvedTheme) => {
        t.colors.text = '#000</style><script>x()</script>';
      },
      '--oc-text',
      '#09090b',
    ],
    [
      'a declaration break in a color',
      (t: ResolvedTheme) => {
        t.colors.positive = 'red; } svg { display: none';
      },
      '--oc-positive',
      '#15803d',
    ],
    [
      'a resource in a color',
      (t: ResolvedTheme) => {
        t.colors.gridline = 'url(https://example.test/a.png)';
      },
      '--oc-gridline',
      'rgba(0, 0, 0, 0.05)',
    ],
    [
      'an import in a font list',
      (t: ResolvedTheme) => {
        t.fonts.family = 'Inter, @import "x"';
      },
      '--oc-font-family',
      '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    ],
    [
      'an unbalanced quote in a font list',
      (t: ResolvedTheme) => {
        t.fonts.mono = '"Menlo, monospace';
      },
      '--oc-font-mono',
      '"JetBrains Mono", "Fira Code", "Cascadia Code", monospace',
    ],
    [
      'a non-finite size',
      (t: ResolvedTheme) => {
        t.chrome.title.fontSize = Number.POSITIVE_INFINITY;
      },
      '--oc-title-size',
      '26px',
    ],
    [
      'an out-of-range weight',
      (t: ResolvedTheme) => {
        t.chrome.title.fontWeight = 5000;
      },
      '--oc-title-weight',
      '600',
    ],
    [
      'a string spacing',
      (t: ResolvedTheme) => {
        (t.spacing as { chromeGap: unknown }).chromeGap = '4px; color: red';
      },
      '--oc-space-2',
      '8px',
    ],
    [
      'a missing branch',
      (t: ResolvedTheme) => {
        delete (t as { chrome?: unknown }).chrome;
      },
      '--oc-subtitle-weight',
      '400',
    ],
  ])('replaces %s with the token default and keeps sibling leaves', (_label, patch, name, fallback) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const css = buildThemeStyleBlock(withLeaves(patch));
    const declarations = rootDeclarations(css);
    expect([declarations[name], declarations['--oc-negative']]).toEqual([fallback, '#aa2233']);
    expect(css).not.toMatch(/script|display: none|example\.test|@import|Infinity|5000|color: red/);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('treats a leaf whose getter throws as invalid instead of failing the export', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const theme = withLeaves((t) => {
      Object.defineProperty(t.colors, 'text', {
        get() {
          throw new Error('hostile');
        },
      });
    });
    expect(rootDeclarations(buildThemeStyleBlock(theme))['--oc-text']).toBe('#09090b');
  });

  it('escapes a root id so it cannot open a rule of its own', () => {
    const css = buildThemeStyleBlock(resolveTheme(), 'a{}b .c\n');
    expect(css).toContain('svg.oc-chart#a\\{\\}b\\20 \\.c\\a ');
    // Every brace left after removing escapes opens one of the block's own rules.
    const blocks = (text: string) => text.replace(/\\[\s\S]/g, '').split('{').length - 1;
    expect(blocks(css)).toBe(blocks(buildThemeStyleBlock(resolveTheme())));
  });
});

describe('prepareSettledExportTheme', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  function attachedSource(): SVGElement {
    const source = document.createElementNS(SVG_NS, 'svg');
    source.style.setProperty('--oc-text', '#135790');
    document.body.append(source);
    return source;
  }

  it('serializes a given theme without reading the live cascade', () => {
    const source = attachedSource();
    const read = vi.spyOn(window, 'getComputedStyle');
    const settled = source.cloneNode(true) as SVGElement;
    settled.style.removeProperty('--oc-text');
    prepareSettledExportTheme(source, settled, resolveTheme({ colors: { text: '#654321' } }));
    expect(read).not.toHaveBeenCalled();
    expect([
      settled.style.getPropertyValue('--oc-text'),
      settled.querySelector('style')?.textContent,
    ]).toEqual(['', expect.stringContaining('--oc-text: #654321')]);
  });

  it('clears inline public tokens, not entrance timing, under an explicit theme', () => {
    const settled = document.createElementNS(SVG_NS, 'svg');
    settled.style.setProperty('--oc-text', '#135790');
    settled.style.setProperty('--oc-animation-duration', '400ms');
    prepareSettledExportTheme(settled, settled, resolveTheme(), true);
    expect([
      settled.style.getPropertyValue('--oc-text'),
      settled.style.getPropertyValue('--oc-animation-duration'),
    ]).toEqual(['', '400ms']);
  });

  it('keeps the live cascade for a direct export with no theme', () => {
    const source = attachedSource();
    const settled = source.cloneNode(false) as SVGElement;
    settled.removeAttribute('style');
    prepareSettledExportTheme(source, settled, undefined);
    expect([settled.style.getPropertyValue('--oc-text'), settled.querySelector('style')]).toEqual([
      '#135790',
      null,
    ]);
  });
});
