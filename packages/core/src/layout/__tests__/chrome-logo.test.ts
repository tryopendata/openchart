import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../../theme/resolve';
import type { LogoPosition } from '../../types/spec';
import { computeChrome } from '../chrome';
import { BRAND_MIN_WIDTH } from '../text-measure';

const src = 'data:image/svg+xml,%3Csvg%20viewBox%3D%220%200%203%201%22%2F%3E';
const logo = { src, height: 20, alt: 'Publisher' };
const positions: LogoPosition[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const chrome = {
  eyebrow: 'News',
  title: 'Title',
  subtitle: 'Subtitle',
  source: 'BLS',
  footer: 'Methodology',
};

describe('theme logo layout', () => {
  it.each([
    [{ ...logo, src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAAoCAYAAABX9yJ4' }, 60],
    [logo, 60],
    [{ ...logo, src: 'data:image/svg+xml,<svg/>' }, 20],
    [{ ...logo, src: 'data:image/svg+xml,<svg/>', width: 75 }, 75],
    [{ ...logo, width: 45 }, 60],
  ])('resolves intrinsic dimensions before explicit width, then square: %j', (input, width) => {
    const theme = resolveTheme({ logo: input });
    const result = computeChrome({}, theme, 680, undefined, 'full', undefined, false);
    expect(result).toEqual({
      topHeight: 0,
      bottomHeight: theme.spacing.chartToFooter + 20 + theme.spacing.padding,
      attributionLayout: 'inline',
      logo: {
        href: input.src,
        x: 680 - theme.spacing.padding - width,
        y: theme.spacing.chartToFooter,
        width,
        height: 20,
        position: 'bottom-right',
        alt: 'Publisher',
      },
    });
  });

  it.each(positions)('reserves %s without overlapping chrome', (position) => {
    const theme = resolveTheme({ logo: { ...logo, position }, rule: { width: 40 } });
    const actual = computeChrome(chrome, theme, 680);
    const plain = computeChrome(chrome, resolveTheme({ rule: theme.rule }), 680);
    const gap = theme.spacing.chromeGap;
    const pad = theme.spacing.padding;
    expect(actual.logo).toEqual({
      href: src,
      x: position.endsWith('left') ? pad : 680 - pad - 60,
      y: position.startsWith('top')
        ? pad
        : position === 'bottom-left'
          ? plain.bottomHeight - pad + gap
          : theme.spacing.chartToFooter,
      width: 60,
      height: 20,
      position,
      alt: 'Publisher',
    });
    if (position === 'top-left') {
      expect(actual).toEqual({
        ...plain,
        logo: actual.logo,
        topHeight: expect.closeTo(plain.topHeight + 20 + gap, 10),
        rule: { ...plain.rule, y: plain.rule!.y + 20 + gap },
        eyebrow: { ...plain.eyebrow, y: plain.eyebrow!.y + 20 + gap },
        title: { ...plain.title, y: plain.title!.y + 20 + gap },
        subtitle: { ...plain.subtitle, y: expect.closeTo(plain.subtitle!.y + 20 + gap, 10) },
      });
    } else if (position === 'top-right') {
      expect(actual).toEqual({
        ...plain,
        logo: actual.logo,
        eyebrow: { ...plain.eyebrow, maxWidth: plain.eyebrow!.maxWidth - 60 - gap },
        title: { ...plain.title, maxWidth: plain.title!.maxWidth - 60 - gap },
        subtitle: { ...plain.subtitle, maxWidth: plain.subtitle!.maxWidth - 60 - gap },
      });
    } else if (position === 'bottom-left') {
      expect(actual).toEqual({
        ...plain,
        logo: actual.logo,
        bottomHeight: plain.bottomHeight + gap + 20,
      });
    } else {
      expect(actual).toEqual({
        ...plain,
        logo: actual.logo,
        watermark: { ...plain.watermark, x: 680 - pad - 60 - Math.max(12, gap) },
        source: { ...plain.source, maxWidth: plain.source!.maxWidth - 60 - Math.max(12, gap) },
        footer: { ...plain.footer, maxWidth: plain.footer!.maxWidth - 60 - Math.max(12, gap) },
        bottomHeight:
          theme.spacing.chartToFooter +
          Math.max(plain.bottomHeight - pad - theme.spacing.chartToFooter, 20) +
          pad,
      });
    }
  });

  it('places a bottom-right logo to the right of an authored brand', () => {
    const theme = resolveTheme({ logo });
    const plain = computeChrome({ brand: 'Publisher' }, resolveTheme(), 680);
    const gap = Math.max(12, theme.spacing.chromeGap);
    expect(computeChrome({ brand: 'Publisher' }, theme, 680)).toEqual({
      ...plain,
      brand: { ...plain.brand, x: plain.brand!.x - 60 - gap },
      bottomHeight: theme.spacing.chartToFooter + 20 + theme.spacing.padding,
      logo: {
        href: src,
        x: 680 - theme.spacing.padding - 60,
        y: theme.spacing.chartToFooter,
        width: 60,
        height: 20,
        position: 'bottom-right',
        alt: 'Publisher',
      },
    });
  });

  it('reserves a tall top-right logo even without text', () => {
    const theme = resolveTheme({ logo: { ...logo, height: 100, position: 'top-right' } });
    expect(computeChrome({}, theme, 680, undefined, 'full', undefined, false)).toEqual({
      topHeight: 100 + theme.spacing.chromeToChart,
      bottomHeight: 0,
      logo: {
        href: src,
        x: 680 - theme.spacing.padding - 300,
        y: theme.spacing.padding,
        width: 300,
        height: 100,
        position: 'top-right',
        alt: 'Publisher',
      },
    });
  });

  it.each(['compact', 'hidden'] as const)('hides logos in %s mode', (mode) => {
    expect(computeChrome(chrome, resolveTheme({ logo }), 680, undefined, mode)).toEqual(
      computeChrome(chrome, resolveTheme(), 680, undefined, mode),
    );
  });
  it('supports a theme-only logo when chrome is omitted', () => {
    expect(computeChrome(undefined, resolveTheme({ logo }), 680)).toEqual(
      computeChrome({}, resolveTheme({ logo }), 680),
    );
  });
  it('hides logos below BRAND_MIN_WIDTH and with chrome.logo false', () => {
    expect(computeChrome(chrome, resolveTheme({ logo }), BRAND_MIN_WIDTH - 1)).toEqual(
      computeChrome(chrome, resolveTheme(), BRAND_MIN_WIDTH - 1),
    );
    expect(computeChrome({ ...chrome, logo: false }, resolveTheme({ logo }), 680)).toEqual(
      computeChrome(chrome, resolveTheme(), 680),
    );
  });
  it.each([
    'javascript:alert(1)',
    'https://example.com/logo.png',
    'data:text/html,<svg/>',
    'data:image/png;base64,"><script>',
  ])('omits unsafe host theme logo %s', (src) => {
    expect(computeChrome(chrome, resolveTheme({ logo: { ...logo, src } }), 680)).toEqual(
      computeChrome(chrome, resolveTheme(), 680),
    );
  });
});
