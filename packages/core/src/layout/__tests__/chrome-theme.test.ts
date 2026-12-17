import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../../theme/resolve';
import type { MeasureTextFn } from '../../types/layout';
import { computeChrome } from '../chrome';
import { estimateTextHeight } from '../text-measure';
import { wrapText } from '../text-wrap';

const body = resolveTheme();
const measure: MeasureTextFn = (text, size, _weight, family) => ({
  width: text.length * (family === 'Georgia' ? 20 : 5),
  height: size * 1.2,
});

describe('theme chrome typography', () => {
  it('uses the title family for layout and leaves supporting text on the body family', () => {
    const chrome = { title: 'Quarterly revenue', subtitle: 'Subtitle', source: 'BLS' };
    const theme = resolveTheme({ chrome: { title: { fontFamily: 'Georgia' } } });
    const result = computeChrome(chrome, theme, 330, measure);
    const plain = computeChrome(chrome, body, 330, measure);
    expect(result).toEqual({
      ...plain,
      topHeight:
        plain.topHeight +
        estimateTextHeight(result.title!.style.fontSize, 1, result.title!.style.lineHeight),
      title: { ...plain.title, style: { ...plain.title!.style, fontFamily: 'Georgia' } },
      subtitle: {
        ...plain.subtitle,
        y:
          plain.subtitle!.y +
          estimateTextHeight(result.title!.style.fontSize, 1, result.title!.style.lineHeight),
      },
    });
    expect(wrapText('Quarterly revenue\nBLS', 20, 700, 280, measure, 'Georgia')).toEqual([
      'Quarterly',
      'revenue',
      'BLS',
    ]);
  });

  it('lets the spec family override the theme family and measures it', () => {
    const theme = resolveTheme({ chrome: { title: { fontFamily: 'Georgia' } } });
    const actual = computeChrome(
      { title: { text: 'Quarterly revenue', style: { fontFamily: 'Arial' } } },
      theme,
      330,
      measure,
    );
    const expected = computeChrome(
      { title: { text: 'Quarterly revenue', style: { fontFamily: 'Arial' } } },
      body,
      330,
      measure,
    );
    expect(actual).toEqual(expected);
    expect(wrapText('Quarterly revenue', 20, 700, 280, measure, 'Arial')).toEqual([
      'Quarterly revenue',
    ]);
  });

  it('measures an authored title family even when the theme uses another family', () => {
    const theme = resolveTheme({ chrome: { title: { fontFamily: 'Arial' } } });
    const actual = computeChrome(
      { title: { text: 'Quarterly revenue', style: { fontFamily: 'Georgia' } } },
      theme,
      330,
      measure,
    );
    const twoLines = computeChrome(
      { title: { text: 'Quarterly\nrevenue', style: { fontFamily: 'Georgia' } } },
      body,
      330,
      measure,
    );
    expect(actual).toEqual({
      ...twoLines,
      title: { ...twoLines.title, text: 'Quarterly revenue' },
    });
  });

  it.each([330, 360, 680])('centers title and rule at width %i and respects dx', (width) => {
    const theme = resolveTheme({
      chrome: { title: { align: 'center' } },
      rule: { width: 40, thickness: 3, color: '#123456' },
    });
    const actual = computeChrome({ title: { text: 'Title', offset: { dx: 7 } } }, theme, width);
    const plain = computeChrome(
      { title: { text: 'Title', offset: { dx: 7 } } },
      resolveTheme({ rule: theme.rule }),
      width,
    );
    expect(actual).toEqual({
      ...plain,
      title: {
        ...plain.title,
        x: width / 2 + 7,
        style: { ...plain.title!.style, textAnchor: 'middle' },
      },
      rule: { ...plain.rule, x: width / 2 + 7 - 20 },
    });
  });

  it.each([
    'watermark',
    'brand',
  ] as const)('stacks a right-aligned source above the %s', (attribution) => {
    const theme = resolveTheme({
      chrome: { source: { align: 'right' }, title: { align: 'right' } },
      rule: { width: 40 },
    });
    const chrome = {
      title: 'Title',
      source: 'BLS',
      ...(attribution === 'brand' ? { brand: 'Publisher' } : {}),
    };
    const actual = computeChrome(chrome, theme, 680);
    const plain = computeChrome(chrome, resolveTheme({ rule: theme.rule }), 680);
    const sourceHeight = estimateTextHeight(
      actual.source!.style.fontSize,
      1,
      actual.source!.style.lineHeight,
    );
    const shift = sourceHeight + theme.spacing.chromeGap;
    expect(actual).toEqual({
      ...plain,
      title: {
        ...plain.title,
        x: 680 - theme.spacing.padding,
        style: { ...plain.title!.style, textAnchor: 'end' },
      },
      rule: { ...plain.rule, x: 680 - theme.spacing.padding - 40 },
      source: {
        ...plain.source,
        x: 680 - theme.spacing.padding,
        maxWidth: 680 - theme.spacing.padding * 2 - 5,
        style: { ...plain.source!.style, textAnchor: 'end' },
      },
      [attribution]: { ...plain[attribution], y: plain[attribution]!.y + shift },
      bottomHeight:
        theme.spacing.chartToFooter +
        shift +
        estimateTextHeight(
          plain[attribution]!.style.fontSize,
          1,
          plain[attribution]!.style.lineHeight,
        ) +
        theme.spacing.padding,
      attributionLayout: 'stacked',
    });
  });

  it('measures the prefix but preserves the authored source text', () => {
    const theme = resolveTheme({ chrome: { source: { prefix: 'Source: ' } } });
    const actual = computeChrome({ source: 'BLS' }, theme, 90, measure, 'full', undefined, false);
    const displayed = computeChrome(
      { source: 'Source: BLS' },
      body,
      90,
      measure,
      'full',
      undefined,
      false,
    );
    expect(actual).toEqual({
      ...displayed,
      source: { ...displayed.source, text: 'BLS', prefix: 'Source: ' },
    });
    expect(actual.bottomHeight).toBeGreaterThan(
      computeChrome({ source: 'BLS' }, body, 90, measure, 'full', undefined, false).bottomHeight,
    );
  });

  it('does not duplicate an existing trimmed case-insensitive prefix', () => {
    const theme = resolveTheme({ chrome: { source: { prefix: 'Source: ' } } });
    expect(computeChrome({ source: '  source: BLS' }, theme, 330)).toEqual(
      computeChrome({ source: '  source: BLS' }, body, 330),
    );
  });

  it('applies prefix and alignment to every themed element', () => {
    for (const key of ['eyebrow', 'title', 'subtitle', 'source', 'byline', 'footer'] as const) {
      const theme = resolveTheme({ chrome: { [key]: { prefix: 'Note: ', align: 'center' } } });
      const actual = computeChrome(
        { [key]: 'Text' },
        theme,
        680,
        undefined,
        'full',
        undefined,
        false,
      );
      const plain = computeChrome(
        { [key]: 'Note: Text' },
        body,
        680,
        undefined,
        'full',
        undefined,
        false,
      );
      expect(actual).toEqual({
        ...plain,
        ...(['source', 'byline', 'footer'].includes(key) ? { attributionLayout: 'stacked' } : {}),
        [key]: {
          ...plain[key],
          text: 'Text',
          prefix: 'Note: ',
          x: 340,
          style: { ...plain[key]!.style, textAnchor: 'middle' },
        },
      });
    }
  });
});

describe('runtime chrome typography and centered regions', () => {
  it.each(['prefix', 'fontFamily'])('ignores a non-string theme %s', (field) => {
    const config = JSON.parse(JSON.stringify({ chrome: { title: { [field]: 42 } } }));
    expect(computeChrome({ title: 'Title' }, resolveTheme(config), 330)).toEqual(
      computeChrome({ title: 'Title' }, body, 330),
    );
  });
  it.each([false, true])('centers in the available region with top-right logo %s', (withLogo) => {
    const config = {
      chrome: { title: { align: 'center' as const } },
      ...(withLogo
        ? {
            logo: {
              src: 'data:image/svg+xml,<svg viewBox="0 0 3 1"/>',
              height: 20,
              position: 'top-right' as const,
            },
          }
        : {}),
    };
    const result = computeChrome(
      { title: { text: 'Title', offset: { dx: 7 } } },
      resolveTheme(config),
      330,
    );
    expect({
      x: result.title!.x,
      textAnchor: result.title!.style.textAnchor,
      maxWidth: result.title!.maxWidth,
    }).toEqual({
      x: (withLogo ? (330 - 60 - 6) / 2 : 330 / 2) + 7,
      textAnchor: 'middle',
      maxWidth: withLogo ? 219 : 285,
    });
  });
});
