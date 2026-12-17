/**
 * SVG renderer frame: title, subtitle and source text with wrapping, the SVG
 * root structure and clip paths, and the brand watermark.
 */

import type { ChartSpec } from '@opendata-ai/openchart-engine';
import { compileChart } from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { lineSpec } from '../__test-fixtures__/specs';
import { renderChartSVG } from '../svg-renderer';
import { COMPILE_OPTS, renderSpec } from './svg-renderer.test-support';

// ---------------------------------------------------------------------------
// Cleanup
// ---------------------------------------------------------------------------

afterEach(() => {
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Chrome elements (title, subtitle, source)
// ---------------------------------------------------------------------------

describe('chart chrome rendering', () => {
  it('renders title text with correct content', () => {
    const { svg } = renderSpec(lineSpec);
    const title = svg.querySelector('.oc-title');
    expect(title).not.toBeNull();
    expect(title!.textContent).toBe('GDP Growth');
  });

  it('renders subtitle text with correct content', () => {
    const { svg } = renderSpec(lineSpec);
    const subtitle = svg.querySelector('.oc-subtitle');
    expect(subtitle).not.toBeNull();
    expect(subtitle!.textContent).toBe('US vs UK over time');
  });

  it('renders source text with correct content', () => {
    const { svg } = renderSpec(lineSpec);
    const source = svg.querySelector('.oc-source');
    expect(source).not.toBeNull();
    expect(source!.textContent).toBe('World Bank');
  });

  it('chrome elements are inside a .oc-chrome group', () => {
    const { svg } = renderSpec(lineSpec);
    const chromeGroup = svg.querySelector('.oc-chrome');
    expect(chromeGroup).not.toBeNull();
    expect(chromeGroup!.querySelector('.oc-title')).not.toBeNull();
  });

  it('title has font styling applied', () => {
    const { svg } = renderSpec(lineSpec);
    const title = svg.querySelector('.oc-title') as SVGElement & ElementCSSInlineStyle;
    expect(title).not.toBeNull();
    const fontFamily = title.style.getPropertyValue('font-family');
    const fontSize = title.style.getPropertyValue('font-size');
    expect(fontFamily).not.toBe('');
    expect(parseFloat(fontSize)).toBeGreaterThan(0);
  });

  it('wraps long title text into tspan elements at narrow widths', () => {
    const longTitleSpec: ChartSpec = {
      mark: 'bar',
      data: [
        { name: 'A', value: 10 },
        { name: 'B', value: 20 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
      chrome: {
        title: 'This is a very long chart title that should definitely wrap at narrow widths',
      },
    };
    // Render at a very narrow width to force wrapping
    const { svg } = renderSpec(longTitleSpec, { width: 250, height: 300 });
    const title = svg.querySelector('.oc-title');
    expect(title).not.toBeNull();
    const tspans = title!.querySelectorAll('tspan');
    expect(tspans.length).toBeGreaterThan(1);
    // Full text should be preserved across tspans
    const fullText = Array.from(tspans)
      .map((t) => t.textContent)
      .join(' ');
    expect(fullText).toBe(
      'This is a very long chart title that should definitely wrap at narrow widths',
    );
  });

  it('does not wrap short title text', () => {
    const { svg } = renderSpec(lineSpec);
    const title = svg.querySelector('.oc-title');
    expect(title).not.toBeNull();
    // Short title should have no tspan children, just direct textContent
    const tspans = title!.querySelectorAll('tspan');
    expect(tspans.length).toBe(0);
    expect(title!.textContent).toBe('GDP Growth');
  });

  it('splits subtitle on newline into multiple tspan lines', () => {
    const spec: ChartSpec = {
      mark: 'bar',
      data: [
        { name: 'A', value: 10 },
        { name: 'B', value: 20 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
      chrome: {
        title: 'Title',
        subtitle: 'Line one\nLine two',
      },
    };
    const { svg } = renderSpec(spec, { width: 600, height: 400 });
    const subtitle = svg.querySelector('.oc-subtitle');
    expect(subtitle).not.toBeNull();
    const tspans = subtitle!.querySelectorAll('tspan');
    // Should produce at least 2 tspans for the two lines
    expect(tspans.length).toBeGreaterThanOrEqual(2);
    const fullText = Array.from(tspans)
      .map((t) => t.textContent)
      .join('\n');
    expect(fullText).toContain('Line one');
    expect(fullText).toContain('Line two');
  });

  it('handles short text with newline that would fit on one line without it', () => {
    const spec: ChartSpec = {
      mark: 'bar',
      data: [
        { name: 'A', value: 10 },
        { name: 'B', value: 20 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
      chrome: {
        title: 'Hi\nThere',
      },
    };
    // Wide enough that "Hi There" would fit on one line, but \n forces two
    const { svg } = renderSpec(spec, { width: 600, height: 400 });
    const title = svg.querySelector('.oc-title');
    expect(title).not.toBeNull();
    const tspans = title!.querySelectorAll('tspan');
    expect(tspans.length).toBe(2);
    expect(tspans[0].textContent).toBe('Hi');
    expect(tspans[1].textContent).toBe('There');
  });

  it('handles consecutive newlines producing empty line segments', () => {
    const spec: ChartSpec = {
      mark: 'bar',
      data: [
        { name: 'A', value: 10 },
        { name: 'B', value: 20 },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
      chrome: {
        title: 'Above\n\nBelow',
      },
    };
    const { svg } = renderSpec(spec, { width: 600, height: 400 });
    const title = svg.querySelector('.oc-title');
    expect(title).not.toBeNull();
    const tspans = title!.querySelectorAll('tspan');
    // 3 segments: "Above", "", "Below"
    expect(tspans.length).toBe(3);
    expect(tspans[0].textContent).toBe('Above');
    expect(tspans[1].textContent).toBe('');
    expect(tspans[2].textContent).toBe('Below');
  });

  it('chart with no chrome specified renders no chrome text elements', () => {
    const noChrome: ChartSpec = {
      mark: 'bar',
      data: [{ name: 'A', value: 10 }],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'name', type: 'nominal' },
      },
    };
    const { svg } = renderSpec(noChrome);
    const chromeGroup = svg.querySelector('.oc-chrome');
    expect(chromeGroup).not.toBeNull();
    // No title/subtitle/source should be in the chrome group
    expect(chromeGroup!.querySelector('.oc-title')).toBeNull();
    expect(chromeGroup!.querySelector('.oc-subtitle')).toBeNull();
    expect(chromeGroup!.querySelector('.oc-source')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// SVG root structure
// ---------------------------------------------------------------------------

describe('SVG root structure', () => {
  it('SVG has correct viewBox matching dimensions', () => {
    const { svg } = renderSpec(lineSpec);
    const viewBox = svg.getAttribute('viewBox');
    expect(viewBox).toBe('0 0 600 400');
  });

  it('SVG groups the named graphic', () => {
    const { svg } = renderSpec(lineSpec);
    expect(svg.getAttribute('role')).toBe('group');
    expect(svg.getAttribute('aria-label')).toBeNull();
    const ariaLabel = svg.querySelector('.oc-graphic[role="img"]')?.getAttribute('aria-label');
    expect(ariaLabel).not.toBeNull();
    expect(ariaLabel!.length).toBeGreaterThan(0);
  });

  it('SVG has oc-chart class', () => {
    const { svg } = renderSpec(lineSpec);
    expect(svg.getAttribute('class')).toBe('oc-chart');
  });

  it('paints the root backdrop before the named graphic', () => {
    const { svg } = renderSpec(lineSpec);
    const firstChild = svg.querySelector('.oc-graphic')!.previousElementSibling!;
    expect(firstChild.tagName.toLowerCase()).toBe('rect');
    expect(Number(firstChild.getAttribute('width'))).toBe(600);
    expect(Number(firstChild.getAttribute('height'))).toBe(400);
  });

  it('SVG has a defs element with clip path', () => {
    const { svg } = renderSpec(lineSpec);
    const defs = svg.querySelector('defs');
    expect(defs).not.toBeNull();
    const clipPath = defs!.querySelector('clipPath');
    expect(clipPath).not.toBeNull();
    expect(clipPath!.getAttribute('id')).toMatch(/^oc-clip-/);
  });

  it('marks group is clipped via clip-path attribute', () => {
    const { svg } = renderSpec(lineSpec);
    const clippedGroup = svg.querySelector('[clip-path]');
    expect(clippedGroup).not.toBeNull();
    expect(clippedGroup!.getAttribute('clip-path')).toMatch(/url\(#oc-clip-/);
  });

  describe('text marks above the plot', () => {
    const layout = compileChart(lineSpec, COMPILE_OPTS);
    const textAbovePlot = (key: string) => ({
      type: 'textMark' as const,
      key,
      x: layout.area.x,
      y: layout.area.y - 20,
      text: 'Male',
      fill: '#000',
      fontSize: 14,
      textAnchor: 'middle' as const,
      data: {},
      aria: { decorative: true },
    });
    const clipRectWith = (key: string) => {
      const marks = [...layout.marks, textAbovePlot(key)];
      const svg = renderChartSVG({ ...layout, marks } as typeof layout, createContainer(600, 400));
      const rect = svg.querySelector('clipPath rect');
      const y = Number(rect!.getAttribute('y'));
      return { top: y, bottom: y + Number(rect!.getAttribute('height')) };
    };

    it('widen the clip for a mirrored bar half label', () => {
      expect(clipRectWith('oc-mirror-half|Male')).toEqual({
        top: layout.area.y - 34,
        bottom: layout.area.y + layout.area.height + 2,
      });
    });

    it('leave the clip at the plot for any other text mark', () => {
      expect(clipRectWith('oc-playback-period')).toEqual({
        top: layout.area.y - 2,
        bottom: layout.area.y + layout.area.height + 2,
      });
    });
  });
});

// ---------------------------------------------------------------------------
// Brand watermark
// ---------------------------------------------------------------------------

describe('brand watermark', () => {
  it('renders "OpenChart" as a single text element', () => {
    const { svg } = renderSpec(lineSpec);
    const brandLink = svg.querySelector('.oc-chrome-ref');
    expect(brandLink).not.toBeNull();
    const text = brandLink!.querySelector('text')!;
    expect(text.textContent).toBe('OpenChart');
  });

  it('links to openchart.steamfield.io', () => {
    const { svg } = renderSpec(lineSpec);
    const links = svg.querySelectorAll('a[href="https://openchart.steamfield.io"]');
    expect(links.length).toBe(1);
  });

  it('is a direct child of SVG root', () => {
    const { svg } = renderSpec(lineSpec);
    const brandLink = svg.querySelector('.oc-chrome-ref');
    expect(brandLink!.parentElement).toBe(svg);
  });

  it('renders after chrome (in the footer row)', () => {
    const { svg } = renderSpec(lineSpec);
    const children = Array.from(svg.children);
    // The chrome group lives inside the wrapped graphic; the brand follows it as
    // the root's last child and sits on the source line's baseline.
    const graphicIdx = children.findIndex((el) =>
      [...el.children].some((child) => child.classList.contains('oc-chrome')),
    );
    const brand = svg.querySelector('.oc-chrome-ref')!;
    expect(graphicIdx).toBeGreaterThanOrEqual(0);
    expect(children.indexOf(brand)).toBe(children.length - 1);
    expect(children.indexOf(brand)).toBeGreaterThan(graphicIdx);
    const source = svg.querySelector('.oc-chrome .oc-source')!;
    expect(source.textContent).toBe('World Bank');
    expect(brand.querySelector('text')!.getAttribute('y')).toBe(source.getAttribute('y'));
  });

  it('skips watermark on very small charts', () => {
    expect(renderSpec(lineSpec).svg.querySelectorAll('.oc-chrome-ref')).toHaveLength(1);
    const { svg } = renderSpec(lineSpec, { width: 100, height: 80 });
    const brandLink = svg.querySelector('.oc-chrome-ref');
    expect(brandLink).toBeNull();
  });

  it('does not render brand when layout.watermark is false', () => {
    expect(renderSpec(lineSpec).svg.querySelectorAll('.oc-chrome-ref')).toHaveLength(1);
    const spec: ChartSpec = { ...lineSpec, watermark: false };
    const { svg, layout } = renderSpec(spec);
    expect(layout.watermark).toBe(false);
    const brandLink = svg.querySelector('.oc-chrome-ref');
    expect(brandLink).toBeNull();
  });
});
