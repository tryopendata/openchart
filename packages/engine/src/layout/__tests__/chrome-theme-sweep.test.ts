import type { LogoPosition, ResolvedChromeElement } from '@opendata-ai/openchart-core';
import { wrapText } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';

const positions: LogoPosition[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const cases = positions.flatMap((position) =>
  [330, 360, 680].flatMap((width) =>
    [12, 14].map((axisTick) => ({ position, width, axisTick, wide: false })),
  ),
);

describe('theme chrome frame sweep', () => {
  it.each([
    'javascript:x',
    'https://example.com/logo.png',
    'data:text/html,x',
    'data:image/png;base64,"><script>',
  ])('omits unsafe logos supplied through host options.theme: %s', (src) => {
    const spec = {
      mark: 'point' as const,
      data: [{ x: 1, y: 2 }],
      encoding: {
        x: { field: 'x', type: 'quantitative' as const },
        y: { field: 'y', type: 'quantitative' as const },
      },
      chrome: { title: 'Title', source: 'BLS' },
    };
    const plain = compileChart(spec, { width: 680, height: 500 });
    const actual = compileChart(spec, {
      width: 680,
      height: 500,
      theme: { logo: { src, height: 20 } },
    });
    expect(actual.chrome).toEqual(plain.chrome);
    expect(actual.area).toEqual(plain.area);
  });

  it.each([
    ...cases,
    ...positions.map((position) => ({ position, width: 330, axisTick: 14, wide: true })),
  ])('$position at $width px with $axisTick px ticks, wide=$wide', ({
    position,
    width,
    axisTick,
    wide,
  }) => {
    const layout = compileChart(
      {
        mark: 'line',
        data: [
          { month: 'March', value: 100 },
          { month: 'April', value: 150 },
          { month: 'May', value: 140 },
        ],
        encoding: {
          x: { field: 'month', type: 'ordinal' },
          y: { field: 'value', type: 'quantitative' },
        },
        chrome: {
          eyebrow: 'News',
          title: 'Employment rose through spring',
          subtitle: 'Monthly observations in 2024',
          source: 'BLS',
          byline: 'By Author',
          footer: 'Methodology',
          ...(wide ? { brand: 'Publisher' } : {}),
        },
        theme: {
          fonts: { sizes: { axisTick } },
          chrome: {
            title: { align: 'center', fontFamily: 'Georgia' },
            subtitle: { align: 'right' },
            source: { align: 'right', prefix: 'Source: ' },
          },
          logo: {
            src: `data:image/svg+xml,<svg viewBox="0 0 ${wide ? 8 : 3} 1"/>`,
            height: wide ? 40 : 20,
            position,
          },
        },
      },
      { width, height: 500 },
    );
    const { chrome, area } = layout;
    expect(area.height).toBeGreaterThan(0);
    expect(chrome.logo).toBeDefined();
    const logo = chrome.logo!;
    expect(logo.x).toBeGreaterThanOrEqual(0);
    expect(logo.x + logo.width).toBeLessThanOrEqual(width);
    if (wide) expect(chrome.title!.maxWidth).toBeGreaterThanOrEqual(120);
    const logoY = logo.y + (position.startsWith('bottom') ? chrome.bottomAnchorY! : 0);
    expect(logoY + logo.height).toBeLessThanOrEqual(chrome.bottomAnchorY! + chrome.bottomHeight);
    const overlaps = (x: number, y: number, width: number, height: number) =>
      logo.x < x + width &&
      logo.x + logo.width > x &&
      logoY < y + height &&
      logoY + logo.height > y;
    expect(overlaps(area.x, area.y, area.width, area.height)).toBe(false);
    function textBox(el: ResolvedChromeElement, anchorY = 0) {
      const lines = wrapText(
        (el.prefix ?? '') + el.text,
        el.style.fontSize,
        el.style.fontWeight,
        el.maxWidth,
      );
      const x =
        el.style.textAnchor === 'middle'
          ? el.x - el.maxWidth / 2
          : el.style.textAnchor === 'end'
            ? el.x - el.maxWidth
            : el.x;
      return {
        x,
        y: el.y + anchorY,
        width: el.maxWidth,
        height: el.style.fontSize * (el.style.lineHeight ?? 1.3) * lines.length,
      };
    }
    // Every authored text element is laid out, so none of the checks below can skip it.
    expect(
      [
        chrome.eyebrow,
        chrome.title,
        chrome.subtitle,
        chrome.source,
        chrome.byline,
        chrome.footer,
      ].map((el) => el !== undefined),
    ).toEqual([true, true, true, true, true, true]);
    for (const el of [chrome.eyebrow, chrome.title, chrome.subtitle]) {
      if (!el) continue;
      const box = textBox(el);
      expect(overlaps(box.x, box.y, box.width, box.height)).toBe(false);
    }
    for (const el of [
      chrome.source,
      chrome.byline,
      chrome.footer,
      chrome.watermark,
      chrome.brand,
    ]) {
      if (!el) continue;
      const box = textBox(el, chrome.bottomAnchorY!);
      expect(overlaps(box.x, box.y, box.width, box.height)).toBe(false);
    }
    const axis = layout.axes.x!;
    expect(axis.ticks.map((tick) => tick.label)).toEqual(['March', 'April', 'May']);
    if (axis.ticks.length) {
      const bottom =
        area.y +
        area.height +
        (axis.labelPadding ?? layout.theme.spacing.xAxisLabelPadding) +
        axis.tickLabelStyle.fontSize;
      expect(bottom).toBeLessThanOrEqual(chrome.bottomAnchorY!);
    }
  });
});
