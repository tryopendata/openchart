import { describe, expect, it } from 'vitest';
import type { ChromeMode } from '../../responsive/breakpoints';
import { adaptTheme } from '../../theme/dark-mode';
import { broadsheet } from '../../theme/presets';
import { resolveTheme } from '../../theme/resolve';
import type { MeasureTextFn } from '../../types/layout';
import type { Chrome } from '../../types/spec';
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

// Every computeChrome call from chrome.test.ts, captured against the scaffold.
const legacyFixtures: Array<{
  chrome?: Chrome;
  theme: string;
  width: number;
  measure?: string;
  watermark?: boolean;
  mode?: ChromeMode;
  padding?: number;
  legendHeight?: number;
  cramped?: boolean;
}> = [
  {
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: false,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 600,
    mode: 'hidden',
    watermark: false,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 600,
    mode: 'hidden',
    watermark: true,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 100,
    mode: 'hidden',
    watermark: true,
  },
  {
    chrome: {},
    theme: 'default',
    width: 600,
  },
  {
    chrome: {},
    theme: 'default',
    width: 100,
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 600,
    mode: 'compact',
  },
  {
    chrome: {
      title: 'Title',
      source: 'Source',
    },
    theme: 'default',
    width: 100,
    mode: 'compact',
  },
  {
    chrome: {
      title: 'GDP Growth Rate',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Subtitle text',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Subtitle',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      source: 'Source: World Bank',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: {
        text: 'Custom Title',
        style: {
          fontSize: 24,
          fontWeight: 700,
          color: '#ff0000',
        },
      },
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Subtitle',
      source: 'Source',
      byline: 'By Author',
      footer: 'Footer note',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
      subtitle: 'Subtitle text',
    },
    theme: 'default',
    width: 800,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
      subtitle: 'Subtitle text',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: {
        text: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
        style: {
          maxLines: 2,
        },
      },
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Line one\nLine two',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: {
        text: 'Global Economic Recovery Trends Show Surprising Resilience Across Major Markets',
        style: {
          maxLines: 20,
        },
      },
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Line one\nLine two',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Line one Line two',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Above\n\nBelow',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Above\nBelow',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'This is a very long segment that should wrap at narrow widths on its own\nShort',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'This is a very long segment that should wrap at narrow widths on its own',
    },
    theme: 'default',
    width: 300,
  },
  {
    chrome: {
      title: 'Quarterly revenue by region',
    },
    theme: 'default',
    width: 600,
    measure: 'wide',
  },
  {
    chrome: {
      title: 'Quarterly revenue by region',
    },
    theme: 'default',
    width: 600,
    measure: 'narrow',
  },
  {
    chrome: {
      title: 'Title',
    },
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: false,
  },
  {
    chrome: {
      source: 'Source: World Bank',
    },
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: true,
  },
  {
    chrome: {
      source: 'Source: World Bank',
    },
    theme: 'default',
    width: 600,
    mode: 'full',
    watermark: false,
  },
  {
    chrome: {
      title: 'Title',
    },
    theme: 'default',
    width: 600,
  },
  {
    chrome: {
      eyebrow: 'Kicker',
      title: 'Title',
      subtitle: 'Subtitle',
    },
    theme: 'broadsheet',
    width: 600,
  },
  {
    chrome: {
      eyebrow: 'Kicker',
      title: 'Title',
      subtitle: 'Subtitle',
    },
    theme: 'broadsheet-no-rule',
    width: 600,
  },
  {
    chrome: {
      source: 'Source',
    },
    theme: 'broadsheet',
    width: 600,
  },
  {
    chrome: {
      title: 'Title',
      subtitle: 'Sub',
    },
    theme: 'broadsheet',
    width: 600,
    mode: 'compact',
  },
];

// The v9 defaults the legacy geometry was recorded with, set explicitly.
const v9Typography = resolveTheme({
  fonts: { family: body.fonts.family, sizes: { subtitle: 14, axisTick: 12 } },
  chrome: { title: { fontWeight: 600 } },
});

it('preserves legacy chrome geometry with the broadsheet headline following its text ink', () => {
  const results = legacyFixtures.map((f) => {
    const theme = f.theme === 'default' ? v9Typography : resolveTheme(broadsheet);
    const fixtureTheme = f.theme === 'broadsheet-no-rule' ? { ...theme, rule: null } : theme;
    const measurer: MeasureTextFn | undefined = f.measure
      ? (text, fontSize) => ({
          width: text.length * fontSize * (f.measure === 'wide' ? 10 : 0.1),
          height: fontSize * 1.2,
        })
      : undefined;
    return computeChrome(
      f.chrome,
      fixtureTheme,
      f.width,
      measurer,
      f.mode ?? 'full',
      f.padding,
      f.watermark ?? true,
      f.legendHeight,
      f.cramped,
    );
  });
  expect(results).toEqual(
    JSON.parse(`[
  {
    "topHeight": 0,
    "bottomHeight": 0
  },
  {
    "topHeight": 0,
    "bottomHeight": 0
  },
  {
    "topHeight": 0,
    "bottomHeight": 47.6,
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    }
  },
  {
    "topHeight": 0,
    "bottomHeight": 0
  },
  {
    "topHeight": 0,
    "bottomHeight": 47.6,
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 0,
    "bottomHeight": 0
  },
  {
    "topHeight": 45.9,
    "bottomHeight": 47.6,
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    }
  },
  {
    "topHeight": 23.849999999999994,
    "bottomHeight": 0,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 55,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 19,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    }
  },
  {
    "topHeight": 45.9,
    "bottomHeight": 47.6,
    "title": {
      "text": "GDP Growth Rate",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 72.2,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle text",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 72.2,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 0,
    "bottomHeight": 48.8,
    "source": {
      "text": "Source: World Bank",
      "x": 20,
      "y": 12,
      "maxWidth": 487.898,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 43.599999999999994,
    "bottomHeight": 47.6,
    "title": {
      "text": "Custom Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 24,
        "fontWeight": 700,
        "fill": "#ff0000",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 45.9,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 72.2,
    "bottomHeight": 94.39999999999999,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "source": {
      "text": "Source",
      "x": 20,
      "y": 12,
      "maxWidth": 487.898,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "byline": {
      "text": "By Author",
      "x": 20,
      "y": 34.8,
      "maxWidth": 487.898,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "footer": {
      "text": "Footer note",
      "x": 20,
      "y": 57.599999999999994,
      "maxWidth": 487.898,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 102.1,
    "bottomHeight": 47.6,
    "title": {
      "text": "Global Economic Recovery Trends Show Surprising Resilience Across Major Markets",
      "x": 20,
      "y": 20,
      "maxWidth": 755,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle text",
      "x": 20,
      "y": 85.8,
      "maxWidth": 755,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 780,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 115.94999999999999,
    "bottomHeight": 47.6,
    "title": {
      "text": "Global Economic Recovery Trends Show Surprising Resilience Across Major Markets",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle text",
      "x": 20,
      "y": 118,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 11,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 94,
    "bottomHeight": 47.6,
    "title": {
      "text": "Global Economic Recovery Trends Show Surprising Resilience Across Major Markets",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 48,
    "bottomHeight": 47.6,
    "title": {
      "text": "Global Economic Recovery Trends Show Surprising Resilience Across Major Markets",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "maxLines": 2,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 48,
    "bottomHeight": 47.6,
    "title": {
      "text": "Line one\\nLine two",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 94,
    "bottomHeight": 47.6,
    "title": {
      "text": "Global Economic Recovery Trends Show Surprising Resilience Across Major Markets",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 94,
    "bottomHeight": 47.6,
    "title": {
      "text": "Global Economic Recovery Trends Show Surprising Resilience Across Major Markets",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "maxLines": 20,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 92.5,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Line one\\nLine two",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 72.2,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Line one Line two",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 112.80000000000001,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Above\\n\\nBelow",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 92.5,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Above\\nBelow",
      "x": 20,
      "y": 55.9,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 78.85,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "This is a very long segment that should wrap at narrow widths on its own\\nShort",
      "x": 20,
      "y": 49,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 11,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 62.900000000000006,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 20,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "This is a very long segment that should wrap at narrow widths on its own",
      "x": 20,
      "y": 49,
      "maxWidth": 255,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 11,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 280,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 135.6,
    "bottomHeight": 47.6,
    "title": {
      "text": "Quarterly revenue by region",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 1080,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 45.9,
    "bottomHeight": 47.6,
    "title": {
      "text": "Quarterly revenue by region",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 10.8,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 45.9,
    "bottomHeight": 0,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    }
  },
  {
    "topHeight": 0,
    "bottomHeight": 48.8,
    "source": {
      "text": "Source: World Bank",
      "x": 20,
      "y": 12,
      "maxWidth": 487.898,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 0,
    "bottomHeight": 48.8,
    "source": {
      "text": "Source: World Bank",
      "x": 20,
      "y": 12,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 45.9,
    "bottomHeight": 47.6,
    "title": {
      "text": "Title",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 26,
        "fontWeight": 600,
        "fill": "#09090b",
        "lineHeight": 1.15,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#71717a",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 107.02,
    "bottomHeight": 47.6,
    "rule": {
      "x": 20,
      "y": 20,
      "width": 40,
      "thickness": 3,
      "color": "#e3120b"
    },
    "eyebrow": {
      "text": "Kicker",
      "x": 20,
      "y": 31,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 11,
        "fontWeight": 700,
        "fill": "#e3120b",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "title": {
      "text": "Title",
      "x": 20,
      "y": 54.4,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 24,
        "fontWeight": 700,
        "fill": "#1a1714",
        "lineHeight": 1.18,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle",
      "x": 20,
      "y": 90.72,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#6b645c",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 96.02,
    "bottomHeight": 47.6,
    "eyebrow": {
      "text": "Kicker",
      "x": 20,
      "y": 20,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 11,
        "fontWeight": 700,
        "fill": "#e3120b",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "title": {
      "text": "Title",
      "x": 20,
      "y": 43.4,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 24,
        "fontWeight": 700,
        "fill": "#1a1714",
        "lineHeight": 1.18,
        "textAnchor": "start"
      }
    },
    "subtitle": {
      "text": "Subtitle",
      "x": 20,
      "y": 79.72,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 14,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.45,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#6b645c",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 0,
    "bottomHeight": 47.6,
    "source": {
      "text": "Source",
      "x": 20,
      "y": 12,
      "maxWidth": 487.898,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 11,
        "fontWeight": 400,
        "fill": "#71717a",
        "lineHeight": 1.4,
        "textAnchor": "start"
      }
    },
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#6b645c",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "attributionLayout": "inline"
  },
  {
    "topHeight": 55.31999999999999,
    "bottomHeight": 47.6,
    "watermark": {
      "text": "OpenChart",
      "x": 580,
      "y": 12,
      "maxWidth": 60.102000000000004,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 12,
        "fontWeight": 600,
        "fill": "#6b645c",
        "textAnchor": "end",
        "lineHeight": 1.3
      }
    },
    "rule": {
      "x": 20,
      "y": 20,
      "width": 40,
      "thickness": 3,
      "color": "#e3120b"
    },
    "title": {
      "text": "Title",
      "x": 20,
      "y": 31,
      "maxWidth": 555,
      "style": {
        "fontFamily": "\\"Inter Variable\\", Inter, -apple-system, BlinkMacSystemFont, \\"Segoe UI\\", Roboto, sans-serif",
        "fontSize": 24,
        "fontWeight": 700,
        "fill": "#1a1714",
        "lineHeight": 1.18,
        "textAnchor": "start"
      }
    }
  }
]`),
  );
});

it('lays out the promoted default chrome and grows only by the larger subtitle line', () => {
  const chrome = { eyebrow: 'Kicker', title: 'Title', subtitle: 'Sub', source: 'BLS' };
  const promoted = computeChrome(chrome, body, 680);
  const legacy = computeChrome(chrome, v9Typography, 680);
  const pick = (layout: typeof promoted) =>
    (['eyebrow', 'title', 'subtitle', 'source'] as const).map((key) => {
      const { fontFamily, fontSize, fontWeight, fill } = layout[key]!.style;
      return { key, y: layout[key]!.y, fontFamily, fontSize, fontWeight, fill };
    });
  expect(pick(promoted)).toEqual([
    {
      key: 'eyebrow',
      y: 20,
      fontFamily: body.fonts.family,
      fontSize: 11,
      fontWeight: 500,
      fill: '#0e7490',
    },
    {
      key: 'title',
      y: 41.4,
      fontFamily: `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${body.fonts.family}`,
      fontSize: 26,
      fontWeight: 700,
      fill: '#09090b',
    },
    {
      key: 'subtitle',
      y: 77.3,
      fontFamily: body.fonts.family,
      fontSize: 15,
      fontWeight: 400,
      fill: '#71717a',
    },
    {
      key: 'source',
      y: 12,
      fontFamily: body.fonts.family,
      fontSize: 12,
      fontWeight: 400,
      fill: '#71717a',
    },
  ]);
  expect(promoted.topHeight).toBe(95.05);
  expect(promoted.topHeight - legacy.topHeight).toBeCloseTo(15 * 1.45 - 14 * 1.45, 6);
  expect(promoted.bottomHeight).toBe(legacy.bottomHeight);
  expect(computeChrome(chrome, adaptTheme(body), 680).eyebrow!.style.fill).toBe('#06b6d4');
});
