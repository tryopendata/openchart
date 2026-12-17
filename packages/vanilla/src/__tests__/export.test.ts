/**
 * Export utility tests.
 *
 * Tests exportSVG, exportSVGWithFonts, exportCSV, exportPNG, and exportJPG
 * functions directly, verifying SVG string validity, font embedding,
 * dimension parsing, CSV formatting, and raster export interfaces.
 */

import {
  type ChartSpec,
  cssTokenDefault,
  type ResolvedTheme,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import type { CompileOptions } from '@opendata-ai/openchart-engine';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { barSpec, lineSpec } from '../__test-fixtures__/specs';
import {
  exportCSV,
  exportJPG,
  exportPNG,
  exportSVG,
  exportSVGWithFonts,
  getSVGBackgroundColor,
} from '../export';
import { ExportRequestError } from '../export-request-error';
import { createChart } from '../mount';
import { createSankey } from '../sankey-mount';
import { type CanvasStub, stubCanvas2D } from '../scatter-canvas/__tests__/canvas-stub';
import { renderChartSVG } from '../svg-renderer';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const COMPILE_OPTS: CompileOptions = { width: 600, height: 400 };

function renderToSVG(spec = lineSpec) {
  const container = createContainer();
  const layout = compileChart(spec, COMPILE_OPTS);
  return renderChartSVG(layout, container);
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// exportSVG
// ---------------------------------------------------------------------------

describe('exportSVG', () => {
  it('returns a string starting with <svg', () => {
    const svg = renderToSVG();
    const result = exportSVG(svg);
    expect(result.startsWith('<svg')).toBe(true);
  });

  it('returned string contains viewBox attribute', () => {
    const svg = renderToSVG();
    const result = exportSVG(svg);
    expect(result).toContain('viewBox="0 0 600 400"');
  });

  it('returned string contains chart chrome text content', () => {
    const svg = renderToSVG(lineSpec);
    const result = exportSVG(svg);
    expect(result).toContain('GDP Growth');
    expect(result).toContain('US vs UK over time');
    expect(result).toContain('World Bank');
  });

  it('returned string contains SVG namespace', () => {
    const svg = renderToSVG();
    const result = exportSVG(svg);
    expect(result).toContain('xmlns');
    expect(result).toContain('http://www.w3.org/2000/svg');
  });

  it('returned string includes mark elements', () => {
    const svg = renderToSVG(barSpec);
    const result = exportSVG(svg);
    // Bar chart should have rect elements
    expect(result).toContain('<rect');
    expect(result).toContain('oc-mark-rect');
  });

  it('returned string is well-formed XML (ends with closing svg tag)', () => {
    const svg = renderToSVG();
    const result = exportSVG(svg);
    expect(result.endsWith('</svg>')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// exportSVGWithFonts
// ---------------------------------------------------------------------------

describe('exportSVGWithFonts', () => {
  function installFontFixtures(weights: Array<string | number> = [400, 500, 600, 700]) {
    const stylesheet = document.createElement('style');
    stylesheet.textContent = weights
      .map(
        (weight) =>
          `@font-face { font-family: 'ExportFont'; font-weight: ${weight}; src: url('https://fonts.example/face-${weight}.woff2') format('woff2'); }`,
      )
      .join('\n');
    document.body.appendChild(stylesheet);
    // Only the network boundary is stubbed; font discovery, rendering and
    // serialization run through the production export pipeline.
    const fetchFont = vi.fn(async (_url: string) => new Response(new Uint8Array([1, 2, 3])));
    vi.stubGlobal('fetch', fetchFont);
    return fetchFont;
  }

  it('embeds inline-styled fonts from a terminal Sankey with attribution disabled', async () => {
    const fetchFont = installFontFixtures();
    const container = createContainer(390, 420);
    const sankey = createSankey(
      container,
      {
        type: 'sankey',
        data: [{ from: 'Supply', to: 'Demand', value: 12 }],
        encoding: {
          source: { field: 'from', type: 'nominal' },
          target: { field: 'to', type: 'nominal' },
          value: { field: 'value', type: 'quantitative' },
        },
        chrome: { title: 'Where the energy goes' },
      },
      { watermark: false, theme: { fonts: { family: 'ExportFont, sans-serif' } } },
    );
    expect(container.querySelector('text[font-family]')).toBeNull();
    const exported = await sankey.export('svg-with-fonts');
    expect(fetchFont).toHaveBeenCalled();
    expect(exported).toContain("font-family: 'ExportFont'");
    expect(exported).toContain("src: url('data:font/woff2;base64,AQID')");
    // Embedding the detached export must not mutate the interactive SVG.
    expect(container.querySelector('svg style')).toBeNull();
    sankey.destroy();
  });

  it('embeds inherited span fonts and gives inline styles precedence over attributes', async () => {
    const fetchFont = installFontFixtures();
    const svg = renderToSVG();
    const title = svg.querySelector<SVGTextElement>('.oc-title')!;
    title.setAttribute('font-family', 'UnusedFont');
    title.setAttribute('font-weight', '900');
    title.style.fontFamily = 'ExportFont, sans-serif';
    title.style.fontWeight = 'normal';
    const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
    span.style.fontWeight = 'bold';
    span.textContent = ' highlighted';
    title.appendChild(span);

    const exported = await exportSVGWithFonts(svg);
    expect(fetchFont.mock.calls.map(([url]) => url).sort()).toEqual([
      'https://fonts.example/face-400.woff2',
      'https://fonts.example/face-700.woff2',
    ]);
    expect(exported).toContain("font-family: 'ExportFont'; font-weight: 400");
    expect(exported).toContain("font-family: 'ExportFont'; font-weight: 700");
  });

  it.each([
    ['normal', '400'],
    ['bold', '700'],
  ])('matches a %s font-face declaration to its numeric text weight', async (keyword, weight) => {
    const fetchFont = installFontFixtures([keyword]);
    const svg = renderToSVG();
    const title = svg.querySelector<SVGTextElement>('.oc-title')!;
    title.style.fontFamily = 'ExportFont';
    title.style.fontWeight = weight;
    const exported = await exportSVGWithFonts(svg);
    expect(fetchFont).toHaveBeenCalledWith(`https://fonts.example/face-${keyword}.woff2`);
    expect(exported).toContain(`font-family: 'ExportFont'; font-weight: ${weight}`);
  });

  it('resets an initial text weight instead of inheriting the ancestor weight', async () => {
    const fetchFont = installFontFixtures();
    const svg = renderToSVG();
    svg.style.fontWeight = '700';
    const title = svg.querySelector<SVGTextElement>('.oc-title')!;
    title.style.fontFamily = 'ExportFont';
    title.style.fontWeight = 'initial';
    const exported = await exportSVGWithFonts(svg);
    expect(fetchFont.mock.calls.map(([url]) => url)).toEqual([
      'https://fonts.example/face-400.woff2',
    ]);
    expect(exported).toContain("font-family: 'ExportFont'; font-weight: 400");
  });

  it('does not inherit an authored font family through an initial declaration', async () => {
    const fetchFont = installFontFixtures();
    const svg = renderToSVG();
    svg.style.fontFamily = 'ExportFont';
    const title = svg.querySelector<SVGTextElement>('.oc-title')!;
    title.style.fontFamily = 'initial';
    const exported = await exportSVGWithFonts(svg);
    expect(fetchFont).not.toHaveBeenCalled();
    expect(exported).not.toContain('@font-face');
  });

  it('forwards supplied fonts and warnings from mounted chart exports', async () => {
    const container = createContainer();
    const chart = createChart(container, lineSpec, {
      width: 600,
      height: 400,
      theme: { fonts: { family: 'Brand' } },
    });
    const warn = vi.fn();
    const output = await chart.export('svg-with-fonts', {
      fonts: [{ family: 'Brand', data: new Uint8Array([1, 2, 3]) }],
      onFontWarning: warn,
    });
    expect(output).toContain('data:font/woff2;base64,AQID');
    expect(warn).toHaveBeenCalled();
    expect(chart.export('svg')).not.toContain('@font-face');
    chart.destroy();
  });

  it.each([
    exportPNG,
    exportJPG,
  ])('forwards font options to raster preparation', async (exportRaster) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.setAttribute('font-family', 'Brand');
    svg.appendChild(text);
    const warn = vi.fn();
    await expect(exportRaster(svg, { onFontWarning: warn })).rejects.toThrow();
    expect(warn).toHaveBeenCalledWith({
      family: 'Brand',
      weight: '400',
      style: 'normal',
      reason: 'no-source',
    });
  });

  it('returns a promise', () => {
    const svg = renderToSVG();
    const result = exportSVGWithFonts(svg);
    expect(result).toBeInstanceOf(Promise);
  });

  it('resolves to a valid SVG string', async () => {
    const svg = renderToSVG();
    const result = await exportSVGWithFonts(svg);
    expect(result.startsWith('<svg')).toBe(true);
    expect(result.endsWith('</svg>')).toBe(true);
  });

  it('skips font embedding when embedFonts is false', async () => {
    const svg = renderToSVG();
    const result = await exportSVGWithFonts(svg, { embedFonts: false });
    // Should not contain @font-face (no stylesheets in test env anyway)
    expect(result).not.toContain('@font-face');
  });

  it('produces valid SVG even without stylesheets in the document', async () => {
    const svg = renderToSVG();
    // In test env, no Google Fonts stylesheets exist, so font collection
    // should gracefully return nothing and the export should still work
    const result = await exportSVGWithFonts(svg);
    expect(result).toContain('viewBox="0 0 600 400"');
  });

  /** A theme over the defaults whose leaves refer to roles, fallbacks or the page. */
  function themeWith(colors: Record<string, string>, family?: string): ResolvedTheme {
    const base = resolveTheme();
    return {
      ...base,
      colors: { ...base.colors, ...colors },
      fonts: { ...base.fonts, family: family ?? base.fonts.family },
    };
  }

  it('keeps resolved siblings of an unreadable direct export leaf', async () => {
    const theme = themeWith({ text: 'var(--brand, #205032)' });
    Object.defineProperty(theme.colors, 'gridline', {
      enumerable: true,
      get() {
        throw new Error('unusable paint');
      },
    });
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const result = await exportSVGWithFonts(renderToSVG(), { embedFonts: false, theme });
      expect(result).toContain('--oc-text: #205032;');
      expect(result).toContain(`--oc-gridline: ${cssTokenDefault('--oc-gridline', 'light')};`);
      expect(warning.mock.calls.flat().join(' ')).toContain('/colors/gridline');
    } finally {
      warning.mockRestore();
    }
  });

  it('declares a given theme with its references made concrete', async () => {
    const theme = themeWith(
      { text: 'var(--oc-positive)', positive: '#0b6e4f', gridline: 'var(--rule, #c0c0c0)' },
      'var(--brand-font, Georgia), serif',
    );
    const before = structuredClone(theme);
    const result = await exportSVGWithFonts(renderToSVG(), { embedFonts: false, theme });
    const declared = (name: string) => result.match(new RegExp(`${name}: ([^;]+);`))?.[1];
    expect(['--oc-text', '--oc-gridline', '--oc-font-family'].map(declared)).toEqual([
      '#0b6e4f',
      '#c0c0c0',
      'Georgia, serif',
    ]);
    expect(theme).toEqual(before);
  });

  it.each([
    ['exportSVGWithFonts', exportSVGWithFonts],
    ['exportPNG', exportPNG],
  ] as const)('%s rejects a theme leaf only a page could resolve, by pointer', async (_name, run) => {
    const theme = themeWith({ text: 'var(--brand)', gridline: 'currentColor' });
    const refusal = await run(renderToSVG(), { embedFonts: false, theme }).catch((error) => error);
    expect(refusal).toBeInstanceOf(ExportRequestError);
    expect({ code: refusal.code, unresolved: refusal.unresolved }).toEqual({
      code: 'UNRESOLVED_PAINT',
      unresolved: [
        { path: '/theme/colors/text', expression: 'var(--brand)' },
        { path: '/theme/colors/gridline', expression: 'currentColor' },
      ],
    });
    expect(refusal.message).toMatch(/^Export cannot resolve \/theme\/colors\/text/);
  });

  it('rejects roles that refer to each other, and resolves one beside the cycle', async () => {
    const theme = themeWith({
      text: 'var(--oc-gridline)',
      gridline: 'var(--oc-text)',
      positive: 'var(--oc-negative)',
    });
    const refusal = await exportSVGWithFonts(renderToSVG(), { embedFonts: false, theme }).catch(
      (error) => error,
    );
    expect(refusal.unresolved).toEqual([
      { path: '/theme/colors/text', expression: 'var(--oc-gridline)' },
      { path: '/theme/colors/gridline', expression: 'var(--oc-text)' },
    ]);
  });
});

// ---------------------------------------------------------------------------
// Dimension parsing (via exportPNG which uses getSVGDimensions internally)
// ---------------------------------------------------------------------------

describe('dimension parsing', () => {
  it('exportPNG reads dimensions from viewBox when width/height are absent', () => {
    const svg = renderToSVG();
    // Verify the SVG has viewBox but no explicit width/height
    expect(svg.getAttribute('viewBox')).toBe('0 0 600 400');
    expect(svg.getAttribute('width')).toBeNull();
    // exportPNG should still work (not fall back to 600x400 by accident)
    const result = exportPNG(svg, { dpi: 1, embedFonts: false });
    expect(result).toBeInstanceOf(Promise);
    result.catch(() => {}); // happy-dom canvas limitations
  });
});

// ---------------------------------------------------------------------------
// exportCSV
// ---------------------------------------------------------------------------

describe('exportCSV', () => {
  it('returns empty string for empty data', () => {
    const result = exportCSV([]);
    expect(result).toBe('');
  });

  it('first line contains column headers from data keys', () => {
    const data = [
      { name: 'Alice', age: 30, city: 'Portland' },
      { name: 'Bob', age: 25, city: 'Seattle' },
    ];
    const result = exportCSV(data);
    const firstLine = result.split('\n')[0];
    expect(firstLine).toBe('name,age,city');
  });

  it('data rows follow header line', () => {
    const data = [
      { name: 'Alice', age: 30 },
      { name: 'Bob', age: 25 },
    ];
    const result = exportCSV(data);
    const lines = result.split('\n');
    expect(lines.length).toBe(3); // 1 header + 2 data rows
    expect(lines[1]).toBe('Alice,30');
    expect(lines[2]).toBe('Bob,25');
  });

  it('escapes values containing commas', () => {
    const data = [{ name: 'Doe, John', value: 42 }];
    const result = exportCSV(data);
    const lines = result.split('\n');
    // Comma in value should be wrapped in double quotes
    expect(lines[1]).toBe('"Doe, John",42');
  });

  it('escapes values containing double quotes', () => {
    const data = [{ name: 'Say "hi"', value: 1 }];
    const result = exportCSV(data);
    const lines = result.split('\n');
    // Double quotes should be doubled and the field wrapped in quotes
    expect(lines[1]).toBe('"Say ""hi""",1');
  });

  it('escapes values containing newlines', () => {
    const data = [{ name: 'Line1\nLine2', value: 1 }];
    const result = exportCSV(data);
    // The entire field should be quoted since it contains a newline
    expect(result).toContain('"Line1\nLine2"');
  });

  it('handles undefined and null values as empty strings', () => {
    const data = [{ a: undefined, b: null, c: 'ok' }];
    const result = exportCSV(data);
    const lines = result.split('\n');
    // undefined and null should render as empty
    expect(lines[1]).toBe(',,ok');
  });

  it('uses keys from first row as headers', () => {
    const data = [
      { x: 1, y: 2, z: 3 },
      { x: 4, y: 5, z: 6 },
    ];
    const result = exportCSV(data);
    expect(result.split('\n')[0]).toBe('x,y,z');
  });
});

// ---------------------------------------------------------------------------
// exportPNG
// ---------------------------------------------------------------------------

describe('exportPNG', () => {
  it('returns a Promise when called with a rendered SVG element', () => {
    const svg = renderToSVG();
    const result = exportPNG(svg, { embedFonts: false });
    expect(result).toBeInstanceOf(Promise);
    result.catch(() => {});
  });
});

// ---------------------------------------------------------------------------
// exportJPG
// ---------------------------------------------------------------------------

describe('exportJPG', () => {
  it('is a function that accepts an SVG element and options', () => {
    expect(typeof exportJPG).toBe('function');
    expect(exportJPG.length).toBeGreaterThanOrEqual(1);
  });

  it('returns a Promise when called with a rendered SVG element', () => {
    const svg = renderToSVG();
    const result = exportJPG(svg, { embedFonts: false });
    expect(result).toBeInstanceOf(Promise);
    // Clean up: catch any rejection from happy-dom canvas limitations
    result.catch(() => {});
  });

  it('accepts quality option between 0 and 1', () => {
    const svg = renderToSVG();
    const result = exportJPG(svg, { quality: 0.5, dpi: 1, embedFonts: false });
    expect(result).toBeInstanceOf(Promise);
    result.catch(() => {});
  });
});

// ---------------------------------------------------------------------------
// getSVGBackgroundColor
// ---------------------------------------------------------------------------

/** A dark scatter spec; canvas mark mode is opted into at mount time. */
function scatterSpec(): ChartSpec {
  return {
    mark: 'point',
    data: Array.from({ length: 20 }, (_, i) => ({ x: i, y: (i * 7) % 100 })),
    encoding: {
      x: { field: 'x', type: 'quantitative' },
      y: { field: 'y', type: 'quantitative' },
    },
    theme: { colors: { background: '#101418' } },
  };
}

describe('getSVGBackgroundColor', () => {
  it('reads the background rect fill in SVG mode, ignoring the fallback', () => {
    const container = createContainer();
    const chart = createChart(container, scatterSpec(), { width: 600, height: 400 });
    const svg = container.querySelector('svg') as SVGElement;
    expect(svg.querySelector(':scope > rect')?.getAttribute('fill')).toBe('#101418');
    expect(getSVGBackgroundColor(svg)).toBe('#101418');
    expect(getSVGBackgroundColor(svg, '#123456')).toBe('#101418');
    chart.destroy();
  });

  it('falls back to white when no fallback is given and the chart has no bg rect', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg') as SVGElement;
    expect(getSVGBackgroundColor(svg)).toBe('#ffffff');
  });

  it('ignores nested rects and paints that cannot fill a canvas', () => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg') as SVGElement;
    const row = document.createElementNS(NS, 'g');
    const track = document.createElementNS(NS, 'rect');
    track.setAttribute('fill', '#123456');
    row.appendChild(track);
    svg.appendChild(row);
    // A bar list track or a tile map tile is not the background.
    expect(getSVGBackgroundColor(svg)).toBe('#ffffff');
    const bg = document.createElementNS(NS, 'rect');
    bg.setAttribute('fill', 'currentColor');
    svg.insertBefore(bg, row);
    expect(getSVGBackgroundColor(svg, '#101418')).toBe('#101418');
    // The default theme's background is transparent: white, not black.
    bg.setAttribute('fill', 'transparent');
    expect(getSVGBackgroundColor(svg, 'transparent')).toBe('#ffffff');
  });

  it("uses the theme's dark background for a canvas-mode chart, not white", () => {
    // happy-dom has no canvas 2D context, so the canvas layer needs a stub.
    const stub: CanvasStub = stubCanvas2D();
    try {
      const container = createContainer();
      const chart = createChart(container, scatterSpec(), {
        width: 600,
        height: 400,
        renderer: 'canvas',
      });
      const svg = container.querySelector('svg') as SVGElement;
      // Canvas mode suppresses the background rect: nothing to read a fill from.
      expect(svg.querySelector('rect[fill]')).toBeNull();

      const layout = chart.layout as { theme: { colors: { background: string } } };
      expect(layout.theme.colors.background).toBe('#101418');
      expect(getSVGBackgroundColor(svg, layout.theme.colors.background)).toBe('#101418');

      chart.destroy();
    } finally {
      stub.restore();
    }
  });
});

it('exports a theme logo in SVG', () => {
  const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"></svg>')}`;
  const chart = createChart(createContainer(), {
    ...lineSpec,
    theme: { logo: { src, width: 20, height: 10, alt: 'Publisher' } },
  });
  try {
    const doc = new DOMParser().parseFromString(chart.export('svg'), 'image/svg+xml');
    expect(
      [...doc.querySelectorAll('image.oc-chrome-logo')].map((image) => [
        image.getAttribute('href'),
        image.querySelector('title')?.textContent,
      ]),
    ).toEqual([[src, 'Publisher']]);
  } finally {
    chart.destroy();
  }
});

it('keeps themed chrome geometry and content across live, static, and SVG export', async () => {
  const { renderStaticSVG } = await import('../static');
  const src = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"></svg>')}`;
  const spec: ChartSpec = {
    ...lineSpec,
    animation: false,
    chrome: { title: 'A title', source: 'BLS' },
    theme: {
      chrome: { title: { align: 'center' }, source: { prefix: 'Source: ' } },
      logo: { src, height: 10, position: 'bottom-right', alt: 'Publisher' },
    },
  };
  const host = createContainer(600, 400);
  const chart = createChart(host, spec, { autoResize: false });
  try {
    const parser = new DOMParser();
    const live = host.querySelector('svg.oc-chart')!;
    const staticDoc = parser.parseFromString(
      renderStaticSVG(spec, {
        width: 600,
        height: 400,
        measureText: chart.layout.measureText,
        precision: null,
      }),
      'image/svg+xml',
    );
    const exported = parser.parseFromString(chart.export('svg'), 'image/svg+xml');
    for (const selector of ['.oc-chrome-logo', '.oc-source', '.oc-title']) {
      const read = (root: ParentNode) => {
        const element = root.querySelector(selector)!;
        return {
          text: element.textContent,
          attrs: Object.fromEntries(
            [...element.attributes].map((attribute) => [attribute.name, attribute.value]),
          ),
        };
      };
      const mounted = read(live);
      const staticResult = read(staticDoc);
      const exportedResult = read(exported);
      const style =
        selector === '.oc-title'
          ? chart.layout.chrome.title?.style
          : chart.layout.chrome.source?.style;
      const staticRoles =
        selector === '.oc-chrome-logo'
          ? {}
          : {
              style: `${mounted.attrs.style} font-variant-numeric: normal;`,
              'font-size': String(style!.fontSize),
              'font-weight': String(style!.fontWeight),
              fill: style!.fill,
              ...(selector === '.oc-title' ? { 'letter-spacing': '-0.022em' } : {}),
            };
      expect(staticResult).toEqual({ ...mounted, attrs: { ...mounted.attrs, ...staticRoles } });
      expect(exportedResult).toEqual(mounted);
    }
  } finally {
    chart.destroy();
  }
});
